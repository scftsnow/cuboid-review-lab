import { expect, test, type Page } from "@playwright/test";
import { workshopPartIds } from "../../src/village/workshopSolids";
import { createVillageTouchStudent } from "./villageTouchStudent";

type SavedFace = { color: string; strokes: Array<{ color: string }> };
type SavedPart = {
  id: string;
  dimensions: { width: number; height: number; depth: number };
  faces: Record<string, SavedFace>;
};

test.use({
  reducedMotion: "reduce",
  deviceScaleFactor: 1,
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Uses Chromium CDP to drive the student canvas.",
);

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

async function readSavedParts(page: Page): Promise<SavedPart[]> {
  return await page.evaluate(() => {
    for (const value of Object.values(localStorage)) {
      try {
        const parsed: unknown = JSON.parse(value);
        const valid = (part: SavedPart) =>
          part && typeof part.id === "string" && part.dimensions && part.faces;
        if (Array.isArray(parsed) && parsed.every(valid))
          return parsed as SavedPart[];
      } catch {
        continue;
      }
    }
    return [];
  });
}

async function touchCanvas(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number } = from,
): Promise<void> {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Part editor canvas has no bounding box");
  const start = {
    x: box.x + box.width * from.x,
    y: box.y + box.height * from.y,
  };
  const end = { x: box.x + box.width * to.x, y: box.y + box.height * to.y };
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [start],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [end],
    });
    await page.waitForTimeout(120);
  } finally {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  }
}

async function openPartEditor(page: Page): Promise<void> {
  await page.addInitScript(
    (input: { ids: string[]; progress: string }) => {
      localStorage.setItem(
        "boxcraft.workshop.found-parts.v1",
        JSON.stringify(input.ids),
      );
      localStorage.setItem("cuboid-review-lab.progress.v1", input.progress);
    },
    {
      ids: [...workshopPartIds],
      progress: JSON.stringify({
        version: 1,
        topicStates: {
          SOLID: {
            stepId: "solid-count",
            quizzes: {
              "solid-classify-check": {
                lastResult: {
                  quizId: "solid-classify-check",
                  correct: true,
                  reasonCodes: [],
                  payload: { outcome: "correct" },
                },
                awaitingAck: false,
                everAcknowledged: true,
              },
            },
          },
        },
        exhibits: { "NET-C": null, "NET-R": null },
      }),
    },
  );
  const student = await createVillageTouchStudent(page);
  await student.openWorkshop("SOLID");
  await expect(heading(page, "구성 요소 찾아 세기")).toBeVisible();
  const fields = page.getByRole("form", { name: "구성 요소 개수 입력" });
  for (const [label, value] of [
    ["면", "6"],
    ["모서리", "12"],
    ["꼭짓점", "8"],
  ] as const) {
    await fields.getByRole("textbox", { name: label, exact: true }).fill(value);
  }
  await button(page, "세기 제출").tap();
  await expect(page.getByText("정답입니다", { exact: true })).toBeVisible();
  await button(page, "확인").tap();
  await expect(heading(page, "도형 부품 만들기")).toBeVisible();
}

test("학생 공방에서 파츠를 만들고 다시 열어 수정한다", async ({ page }) => {
  test.setTimeout(900_000);
  await openPartEditor(page);

  // PE1: dimension groups share one row with compact, borderless steppers.
  const panel = page.locator(
    'aside.workbench-panel[aria-label="도형 부품 만들기"]',
  );
  await expect(panel).toBeVisible();
  const dimensions = panel.locator(".workbench-dimension");
  await expect(dimensions).toHaveCount(3);
  const boxes = await Promise.all([
    dimensions.nth(0).boundingBox(),
    dimensions.nth(1).boundingBox(),
    dimensions.nth(2).boundingBox(),
  ]);
  const top = boxes[0]!.y;
  for (const box of boxes) expect(Math.abs(box!.y - top)).toBeLessThan(2);

  const minus = button(page, "가로 줄이기");
  const plus = button(page, "가로 늘리기");
  const width = dimensions.first().locator("output");
  await expect(minus).toHaveCSS("border-top-width", "0px");
  await expect(plus).toHaveCSS("border-top-width", "0px");
  for (const stepper of [await minus.boundingBox(), await plus.boundingBox()]) {
    expect(stepper!.width).toBeLessThan(44);
    expect(stepper!.height).toBeLessThan(32);
  }
  await expect(width).toHaveText("3");
  await plus.tap();
  await expect(width).toHaveText("4");
  await minus.tap();
  await expect(width).toHaveText("3");
  await plus.tap();
  await expect(width).toHaveText("4");

  const rotate = button(page, "돌리기");
  const draw = button(page, "그리기");
  const fill = button(page, "면 색칠");
  const undo = button(page, "실행 취소");
  const redo = button(page, "다시 실행");
  const gesture = page.locator(".workbench-gesture");
  await expect(rotate).toHaveAttribute("aria-pressed", "true");
  await expect(gesture).toHaveText("도형을 잡고 밀어 돌려 보세요.");
  const canvas = page.locator("canvas").first();
  const beforeRotate = await canvas.screenshot();
  await touchCanvas(page, { x: 0.5, y: 0.5 }, { x: 0.64, y: 0.52 });
  expect((await canvas.screenshot()).equals(beforeRotate)).toBe(false);

  await draw.tap();
  await expect(draw).toHaveAttribute("aria-pressed", "true");
  await expect(rotate).toHaveAttribute("aria-pressed", "false");
  await expect(gesture).toHaveText("도형 면을 잡고 선을 그어 보세요.");
  const color = panel.getByLabel("색상", { exact: true });
  await color.fill("#ffaa00");
  await expect(color).toHaveValue("#ffaa00");
  await expect(undo).toBeDisabled();
  await touchCanvas(page, { x: 0.27, y: 0.48 }, { x: 0.34, y: 0.55 });
  await expect(undo).toBeEnabled();
  await undo.tap();
  await expect(redo).toBeEnabled();
  await redo.tap();
  await expect(undo).toBeEnabled();

  await fill.tap();
  await expect(fill).toHaveAttribute("aria-pressed", "true");
  await expect(draw).toHaveAttribute("aria-pressed", "false");
  await expect(gesture).toHaveText("도형 면을 눌러 색을 칠해 보세요.");
  await touchCanvas(page, { x: 0.3, y: 0.5 });
  await expect(redo).toBeDisabled();
  await undo.tap();
  await expect(redo).toBeEnabled();
  await redo.tap();
  await expect(undo).toBeEnabled();

  await button(page, "저장").tap();
  await expect(panel.locator('p[role="status"]')).toHaveText(/저장했어요/);
  const saved = await readSavedParts(page);
  const first = saved.find(
    (part) =>
      part.dimensions.width === 4 &&
      part.dimensions.height === 3 &&
      part.dimensions.depth === 3,
  );
  expect(first).toBeDefined();
  const firstFaces = Object.values(first!.faces);
  expect(
    firstFaces.some((face) =>
      face.strokes.some((stroke) => stroke.color === "#ffaa00"),
    ),
  ).toBe(true);
  expect(firstFaces.some((face) => face.color === "#ffaa00")).toBe(true);

  const stockPart = button(page, "직육면체 4×3×3");
  await stockPart.tap();
  await expect(stockPart).toHaveAttribute("aria-pressed", "true");
  await expect(dimensions.first().locator("output")).toHaveText("4");
  await fill.tap();
  await color.fill("#22a6b3");
  await touchCanvas(page, { x: 0.3, y: 0.5 });
  await button(page, "수정 저장").tap();
  await expect(panel.locator('p[role="status"]')).toHaveText(/수정했어요/);
  const updated = (await readSavedParts(page)).find(
    (part) => part.id === first!.id,
  );
  expect(updated).toBeDefined();
  expect(updated!.dimensions).toEqual(first!.dimensions);
  expect(
    Object.values(updated!.faces).some((face) => face.color === "#22a6b3"),
  ).toBe(true);
});
