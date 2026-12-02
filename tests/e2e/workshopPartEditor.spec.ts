import { expect, test, type Page } from "@playwright/test";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";
import { activeMemberId } from "./villageNetWorkshopFlow";
import * as touchStudent from "./villageTouchStudent";
import { observeVillagePose, walkFountain } from "./villageFountainWalk";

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

async function readSavedParts(
  page: Page,
  memberId: string,
): Promise<SavedPart[]> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}").parts ?? [],
    "boxcraft.workshop.rewards.v1.member." + memberId,
  );
}

async function touchCanvas(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number } = from,
): Promise<void> {
  const canvas = page.locator(".fountain-edit canvas");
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

async function openPartEditor(page: Page) {
  const pose = observeVillagePose(page);
  await touchStudent.createVillageTouchStudent(page);
  const member = await activeMemberId(page);
  const parts = findRewardRuleByTopic("SOLID")!.parts;
  await page.evaluate(
    ({ member, parts }) => {
      localStorage.setItem(
        "boxcraft.workshop.rewards.v1.member." + member,
        JSON.stringify({
          version: 1,
          parts,
          rewardIds: parts.map(({ id }) => id),
        }),
      );
    },
    { member, parts },
  );
  const cdp = await page.context().newCDPSession(page);
  try {
    await walkFountain(page, cdp, pose, "작품 전시장 열기");
    await button(page, "작품 전시장 열기").tap();
  } finally {
    await cdp.detach();
  }
  await button(page, "내 박스 꾸미기").tap();
  return member;
}

test("작품 전시장에서 받은 박스를 꾸미고 다시 열어 수정한다", async ({
  page,
}) => {
  test.setTimeout(900_000);
  const member = await openPartEditor(page);
  const panel = page.locator(
    'aside.workbench-panel[aria-label="내 박스 꾸미기"]',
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
  await expect(width).toHaveText("2");
  await plus.tap();
  await button(page, "세로 늘리기").tap();
  await button(page, "높이 늘리기").tap();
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
  const canvas = page.locator(".fountain-edit canvas");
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
  await touchCanvas(page, { x: 0.48, y: 0.48 }, { x: 0.53, y: 0.52 });
  await expect(undo).toBeEnabled();
  await undo.tap();
  await expect(redo).toBeEnabled();
  await redo.tap();
  await expect(undo).toBeEnabled();

  await fill.tap();
  await expect(fill).toHaveAttribute("aria-pressed", "true");
  await expect(draw).toHaveAttribute("aria-pressed", "false");
  await expect(gesture).toHaveText("도형 면을 눌러 색을 칠해 보세요.");
  await touchCanvas(page, { x: 0.5, y: 0.5 });
  await expect(redo).toBeDisabled();
  await undo.tap();
  await expect(redo).toBeEnabled();
  await redo.tap();
  await expect(undo).toBeEnabled();

  await button(page, "저장").tap();
  await expect(panel.locator('p[role="status"]')).toHaveText(
    "박스를 저장했어요.",
  );
  const saved = await readSavedParts(page, member);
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

  await button(page, "작업대 닫기").tap();
  await button(page, "내 박스 꾸미기").tap();
  await expect(dimensions.first().locator("output")).toHaveText("4");
  await fill.tap();
  await color.fill("#22a6b3");
  await touchCanvas(page, { x: 0.5, y: 0.48 });
  await button(page, "저장").tap();
  await expect(panel.locator('p[role="status"]')).toHaveText(
    "박스를 저장했어요.",
  );
  const updated = (await readSavedParts(page, member)).find(
    (part) => part.id === first!.id,
  );
  expect(updated).toBeDefined();
  expect(updated!.dimensions).toEqual(first!.dimensions);
  expect(
    Object.values(updated!.faces).some((face) => face.color === "#22a6b3"),
  ).toBe(true);
});
