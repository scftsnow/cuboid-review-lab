import { expect, type Locator, type Page } from "@playwright/test";

const rewardId = "boxcraft-fountain-part-2";
const find = [
  ["right-top", "p2|p3"],
  ["left-top", "p1|p2", "p6|p7"],
  ["right-bottom", "p1|p5", "p6|p7", "p7|p8"],
];
const draw = [
  ["right-top", ["p1|p4", "solid"], ["p4|p8", "dashed"]],
  ["left-bottom", ["p1|p2", "solid"], ["p3|p7", "solid"], ["p5|p6", "dashed"]],
  [
    "left-top",
    ["p2|p6", "solid"],
    ["p3|p4", "solid"],
    ["p6|p7", "dashed"],
    ["p7|p8", "dashed"],
  ],
] as const;

async function tapEdge(page: Page, line: Locator) {
  const center = await line.evaluate((item) => {
    const segment = item as SVGLineElement;
    const x = (segment.x1.baseVal.value + segment.x2.baseVal.value) / 2;
    const y = (segment.y1.baseVal.value + segment.y2.baseVal.value) / 2;
    const p = new DOMPoint(x, y).matrixTransform(segment.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.touchscreen.tap(center.x, center.y);
}

async function point(board: Locator, id: string) {
  const box = await board
    .locator(`[data-point-id="${id}"] .sketch-point-marker`)
    .boundingBox();
  if (!box) throw new Error("Sketch point is missing: " + id);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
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
  const check = () => activity.getByTestId("sketch-submit").tap();
  const result = activity.getByRole("status", { name: "결과 확인" });
  const advance = async (index: number) => {
    await check();
    if (index < 2) {
      await button("다음 문제").tap();
      return;
    }
    await expect(result).toContainText("정답입니다");
    await result.getByRole("button", { name: "확인", exact: true }).tap();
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
  const diagramWidth = (await board.boundingBox())?.width ?? 0;
  expect(diagramWidth).toBeGreaterThan(500);
  await expect(board.getByRole("button")).toHaveCount(0);
  await expect(page.locator(".workbench-panel")).toContainText(
    "한눈에 볼 수 있도록",
  );
  await button("다음 활동").tap();
  await expect(activity).toHaveAttribute("data-step", "sketch-fix");
  for (const [index, [view, ...keys]] of find.entries()) {
    await expect(board).toHaveAttribute("data-view-id", view);
    await expect(board).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(activity.getByText(`문제 ${index + 1} / 3`)).toBeVisible();
    if (index === 1) {
      await tapEdge(page, edge(keys[0]).locator("line").first());
      await check();
      await expect(activity.getByRole("status")).toContainText(
        "모두 골라 보세요",
      );
      await tapEdge(page, edge(keys[0]).locator("line").first());
    }
    for (const key of keys) {
      await tapEdge(page, edge(key).locator("line").first());
      await expect(edge(key)).toHaveAttribute("aria-pressed", "true");
    }
    await advance(index);
  }
  await expect(activity).toHaveAttribute("data-step", "sketch-full");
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
    await activity
      .locator(`[data-testid="sketch-line-style"][data-style="${value}"]`)
      .tap();
  }
  try {
    for (const [index, [view, ...segments]] of draw.entries()) {
      await expect(board).toHaveAttribute("data-view-id", view);
      await expect(activity.getByText(`문제 ${index + 1} / 3`)).toBeVisible();
      if (index === 0) {
        const first = segments[0][0];
        await drag(first);
        await expect(edge(first)).toHaveCount(0);
        await style("solid");
        await check();
        await expect(activity.getByRole("status")).toContainText("빠진 모서리");
      }
      for (const [key, value] of segments) {
        await style(value);
        await drag(key);
        await expect(edge(key)).toHaveAttribute("data-line-style", value);
      }
      await expect(board.getByTestId("sketch-edge")).toHaveCount(12);
      if (index === 2) await expectUnawarded();
      await advance(index);
    }
  } finally {
    await cdp.detach();
  }
  await expect(
    page.getByRole("heading", { name: "받은 파츠 꾸미기" }),
  ).toBeVisible();
  await expect(page.locator(`[data-reward-id="${rewardId}"]`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
}
