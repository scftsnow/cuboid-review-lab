import { expect, type Locator, type Page } from "@playwright/test";
import { expectCenteredCorrect } from "./workshopResult";

const find = [
  ["right-top", "p2|p3"],
  ["left-top-high", "p1|p2", "p6|p7"],
  ["left-top", "p1|p5", "p6|p7", "p7|p8"],
];
const draw = [
  ["right-top", ["p1|p4", "solid"], ["p4|p8", "dashed"]],
  ["left-top", ["p1|p2", "solid"], ["p3|p7", "dashed"], ["p5|p8", "solid"]],
  [
    "right-top-high",
    ["p2|p6", "solid"],
    ["p3|p4", "solid"],
    ["p1|p5", "solid"],
    ["p5|p8", "dashed"],
  ],
] as const;

async function tapEdge(page: Page, line: Locator) {
  const selection = await line.evaluate((item) => {
    const segment = item as SVGLineElement;
    const edge = segment.closest("[data-edge-key]");
    const transform = segment.getScreenCTM();
    if (!edge || !transform) return null;
    const x1 = segment.x1.baseVal.value;
    const y1 = segment.y1.baseVal.value;
    const x2 = segment.x2.baseVal.value;
    const y2 = segment.y2.baseVal.value;
    const candidates = Array.from(
      { length: 15 },
      (_, index) => 0.15 + index * 0.05,
    )
      .filter((t) => t !== 0.5)
      .sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5));
    for (const t of candidates) {
      const p = new DOMPoint(
        x1 + (x2 - x1) * t,
        y1 + (y2 - y1) * t,
      ).matrixTransform(transform);
      const hit = document
        .elementFromPoint(p.x, p.y)
        ?.closest("[data-edge-key]");
      if (hit === edge)
        return {
          point: { x: p.x, y: p.y },
          t,
        };
    }
    return null;
  });
  if (!selection)
    throw new Error("No touch point hits the intended sketch edge");
  await page.touchscreen.tap(selection.point.x, selection.point.y);
}

async function point(board: Locator, id: string) {
  const box = await board
    .locator(`[data-point-id="${id}"] .sketch-point-marker`)
    .boundingBox();
  if (!box) throw new Error("Sketch point is missing: " + id);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function expectUpperView(board: Locator, view: string) {
  await expect(board).toHaveAttribute("data-view-id", view);
  await expect(board).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const faces = await board
    .locator("polygon[data-sketch-face]")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-sketch-face")),
    );
  expect(faces).toHaveLength(3);
  expect(faces).toContain("fFront");
  expect(faces).toContain("fTop");
  expect(faces).not.toContain("fBottom");
}

export async function verifySketchWorkshopFlow(
  page: Page,
  expectUnawarded: () => Promise<unknown>,
) {
  const activity = page.locator('section[data-topic="SKETCH"]');
  const board = activity.getByTestId("sketch-board-svg");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const edge = (key: string) => board.locator(`[data-edge-key="${key}"]`);
  const result = activity.getByRole("status", { name: "결과 확인" });
  const popup = activity.getByRole("dialog", { name: "문제 결과" });
  const advance = async (index: number) => {
    const feedback = index < 2 ? popup : result;
    await expect(feedback).toContainText(
      index < 2 ? "맞았어요!" : "정답입니다",
    );
    await expectCenteredCorrect(page);
    await feedback.getByRole("button", { name: "확인", exact: true }).tap();
    await expect(feedback).toHaveCount(0);
  };

  await expect(activity).toHaveAttribute("data-step", "sketch-view");
  await expect(board).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(board.getByTestId("sketch-edge")).toHaveCount(12);
  await expect(board.locator('[data-line-style="dashed"]')).toHaveCount(3);
  await expect(
    board.locator('[data-line-style="dashed"] line[stroke-dasharray]'),
  ).toHaveCount(3);
  await expect(board.locator('line[stroke="#163b57"]')).toHaveCount(12);
  await expect(
    board.locator('polygon[fill="#74c7ff"][fill-opacity="0.28"]'),
  ).toHaveCount(3);
  await expectUpperView(board, "right-top");
  const diagramWidth = (await board.boundingBox())?.width ?? 0;
  expect(diagramWidth).toBeGreaterThan(500);
  await expect(board.getByRole("button")).toHaveCount(0);
  await expect(page.locator(".workbench-panel")).toContainText(
    "한눈에 볼 수 있도록",
  );
  await button("다음 활동").tap();
  await expect(activity).toHaveAttribute("data-step", "sketch-fix");
  await expect(page.getByRole("button", { name: "정답 확인" })).toHaveCount(0);
  for (const [index, [view, ...keys]] of find.entries()) {
    await expectUpperView(board, view);
    await expect(activity.getByText(`문제 ${index + 1} / 3`)).toBeVisible();
    if (index === 1) {
      const wrong = await board
        .locator("[data-edge-key]")
        .evaluateAll(
          (nodes, expected) =>
            nodes
              .map((node) => node.getAttribute("data-edge-key"))
              .find((id) => id && !expected.includes(id)),
          keys,
        );
      if (!wrong) throw new Error("Missing a distractor edge");
      await tapEdge(page, edge(wrong).locator("line").first());
      await tapEdge(page, edge(keys[0]).locator("line").first());
      await expect(popup).toContainText("모두 골라 보세요");
      await popup.getByRole("button", { name: "확인" }).tap();
      await tapEdge(page, edge(wrong).locator("line").first());
      await tapEdge(page, edge(keys[0]).locator("line").first());
    }
    for (const key of keys) {
      await tapEdge(page, edge(key).locator("line").first());
      await expect(edge(key)).toHaveAttribute("aria-pressed", "true");
    }
    await advance(index);
  }
  await expect(activity).toHaveAttribute("data-step", "sketch-full");
  await expect(
    page
      .locator("aside.workbench-panel")
      .getByRole("group", { name: "선 종류" }),
  ).toBeVisible();
  await expect(activity.getByTestId("sketch-submit")).toHaveCount(0);
  await expectUnawarded();

  const cdp = await page.context().newCDPSession(page);
  async function drag(key: string) {
    const [from, to] = key.split("|");
    const start = await point(board, from);
    const end = await point(board, to);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [start],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [end],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  async function style(value: string) {
    const control = activity.locator(
      `[data-testid="sketch-line-style"][data-style="${value}"]`,
    );
    await expect(async () => {
      if ((await control.getAttribute("aria-pressed")) !== "true")
        await control.tap();
      await expect(control).toHaveAttribute("aria-pressed", "true", {
        timeout: 1000,
      });
    }).toPass({ timeout: 7000 });
  }
  try {
    for (const [index, [view, ...segments]] of draw.entries()) {
      await expectUpperView(board, view);
      await expect(activity.getByText(`문제 ${index + 1} / 3`)).toBeVisible();
      if (index === 0) {
        const first = segments[0][0];
        await drag(first);
        await expect(edge(first)).toHaveCount(0);
        await style("solid");
        await drag(first);
        await expect(popup).toHaveCount(0);
        await drag(segments[1][0]);
        await expect(popup).toContainText("실선과 점선을 확인");
        await popup.getByRole("button", { name: "확인" }).tap();
      }
      for (const [key, value] of segments) {
        await style(value);
        await drag(key);
      }
      if (index === 2) await expectUnawarded();
      await advance(index);
    }
  } finally {
    await cdp.detach();
  }
  await expect(
    page.getByRole("heading", { name: "박스 2개 획득" }),
  ).toBeVisible();
  for (const label of [
    "획득한 보상 박스",
    "자유 제작 박스",
    "편집에서 돌아가기",
    "수정 저장",
  ])
    await expect(page.getByText(label, { exact: false })).toHaveCount(0);
  await expect(button("저장")).toHaveCount(0);
}
