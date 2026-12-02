import { expect, test, type CDPSession, type Page } from "@playwright/test";
import {
  createVillageTouchStudent,
  finishStudentWelcome,
  type VillageTouchStudent,
  type WorkshopTopic,
} from "./villageTouchStudent";
import {
  activeMemberId,
  readExhibits,
  verifyNetWorkshopFlow,
} from "./villageNetWorkshopFlow";
import { progressStorageKey } from "../../src/progress/progressStorageKey";
import { expectCenteredCorrect, workshopResult } from "./workshopResult";
import { answerFaceRelation } from "./villageFacesWorkshopFlow";
import { observeVillagePose, walkFountain } from "./villageFountainWalk";
import { expectWorkshopRewardBoxes } from "./workshopRewardBoxes";

const PARTS = "boxcraft.workshop.parts.v1";
const QUIZZES: Record<WorkshopTopic, readonly string[]> = {
  SOLID: ["solid-classify-check", "solid-count-check"],
  SKETCH: ["sketch-partial-check", "sketch-full-check"],
  FACES: ["faces-base-check", "faces-relation-check"],
  "NET-C": ["net-c-partial-check", "net-c-full-check"],
  "NET-R": ["net-r-partial-check", "net-r-full-check"],
};
const STEPS: Record<WorkshopTopic, string> = {
  SOLID: "solid-count",
  SKETCH: "sketch-full",
  FACES: "faces-select",
  "NET-C": "net-c-build",
  "NET-R": "net-r-build",
};
type Seed = {
  topics?: readonly WorkshopTopic[];
  omit?: WorkshopTopic;
  parts?: readonly unknown[];
};
type Design = {
  color: string;
  strokes: { color: string; points: { x: number; y: number }[] }[];
};
type Part = {
  id: string;
  dimensions: { width: number; height: number; depth: number };
  faces?: Record<string, Design>;
};

test.use({
  viewport: { width: 1180, height: 820 },
  deviceScaleFactor: 1,
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});
test.skip(({ browserName }) => browserName !== "chromium", "CDP touch only");
test.setTimeout(600_000);

const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const area = (page: Page, topic: WorkshopTopic) =>
  topic === "SOLID"
    ? page.locator("aside.workbench-panel")
    : page.locator(
        'section[aria-label="주제 학습"][data-topic="' + topic + '"]',
      );

// prettier-ignore
async function seed(page: Page, memberId: string, options: Seed): Promise<void> {
  const states: Record<string, unknown> = {};
  for (const topic of options.topics ?? []) {
    const ids = QUIZZES[topic].filter((id) => id !== (topic === options.omit ? QUIZZES[topic].at(-1) : ""));
    states[topic] = { stepId: STEPS[topic], quizzes: Object.fromEntries(ids.map((id) => [id, { lastResult: { quizId: id, correct: true, reasonCodes: [] }, awaitingAck: false, everAcknowledged: true }])) };
  }
  const progress = JSON.stringify({ version: 1, topicStates: states, exhibits: { "NET-C": null, "NET-R": null } });
  const partsJson = JSON.stringify(options.parts ?? []);
  await page.evaluate((value: { key: string; progress: string; parts: string }) => {
    localStorage.setItem(value.key, value.progress);
    localStorage.setItem("boxcraft.workshop.parts.v1", value.parts);
  }, { key: progressStorageKey(memberId), progress, parts: partsJson });
}

// prettier-ignore
async function reenter(page: Page): Promise<void> {
  await page.reload({ waitUntil: "domcontentloaded" });
  await btn(page, "시작하기").tap();
  await btn(page, "다음").tap();
  await btn(page, "선택").tap();
  await finishStudentWelcome(page);
  await page.getByRole("group", { name: "이동 조이스틱" }).waitFor({ timeout: 35_000 });
}

// prettier-ignore
async function enter(page: Page, topic: WorkshopTopic, options: Seed = {}): Promise<VillageTouchStudent> {
  const student = await createVillageTouchStudent(page);
  const memberId = await activeMemberId(page);
  await seed(page, memberId, options);
  await reenter(page);
  expect(await activeMemberId(page)).toBe(memberId);
  await expect(async () => student.openWorkshop(topic)).toPass({ timeout: 150_000, intervals: [1000, 2000, 5000] });
  await expect(area(page, topic)).toBeVisible();
  return student;
}

const parts = (page: Page) =>
  page.evaluate(
    (key: string) => JSON.parse(localStorage.getItem(key) ?? "[]") as Part[],
    PARTS,
  );

// prettier-ignore
async function touch(cdp: CDPSession, x: number, y: number, dx = 0, dy = 0) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  if (dx || dy) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y: y + dy }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

// prettier-ignore
async function paint(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const canvas = page.locator("canvas:visible").last();
  const box = (await canvas.boundingBox())!;
  let hit: { x: number; y: number } | undefined;
  const points = [[0.5, 0.5], [0.46, 0.5], [0.54, 0.5], [0.5, 0.44], [0.5, 0.56], [0.42, 0.42], [0.58, 0.58]];
  for (const [fx, fy] of points) {
    const x = box.x + box.width * fx; const y = box.y + box.height * fy;
    const tag = await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.tagName, { x, y });
    if (tag !== "CANVAS") continue;
    const clip = { x: x - 4, y: y - 4, width: 9, height: 9 };
    const before = await page.screenshot({ clip });
    await touch(cdp, x, y);
    if (!before.equals(await page.screenshot({ clip }))) { hit = { x, y }; break; }
  }
  if (!hit) throw new Error("WORKSHOP_FACE_HIT_MISSING");
  await btn(page, "그리기").tap(); await page.locator('input[type="color"]').fill("#1d4ed8");
  const clip = { x: hit.x - 4, y: hit.y - 4, width: 9, height: 9 };
  const before = await page.screenshot({ clip });
  await touch(cdp, hit.x, hit.y, 10, -6);
  expect(before.equals(await page.screenshot({ clip }))).toBe(false);
}

// prettier-ignore
async function openBoxEditorFixture(page: Page) {
  const pose = observeVillagePose(page);
  await createVillageTouchStudent(page);
  const member = await activeMemberId(page);
  const key = "boxcraft.workshop.rewards.v1.member." + member;
  await page.evaluate((storageKey) => localStorage.setItem(storageKey, JSON.stringify({ version: 1, parts: [], rewardIds: ["boxcraft-fountain-part-1"] })), key);
  const cdp = await page.context().newCDPSession(page);
  try { await walkFountain(page, cdp, pose, "작품 전시장 열기"); } finally { await cdp.detach(); }
  await btn(page, "작품 전시장 열기").tap(); await btn(page, "내 박스 꾸미기").tap();
  return () => page.evaluate((storageKey) => (JSON.parse(localStorage.getItem(storageKey) ?? "{}").parts ?? []) as Part[], key);
}

// prettier-ignore
test("B2: 작품 전시장에서 색과 터치 획을 같은 박스로 저장하고 다시 편집한다", async ({ page }) => {
  const readBoxes = await openBoxEditorFixture(page);
  await expect(page.getByRole("group", { name: "꾸밀 박스 선택" }).getByRole("button")).toHaveCount(2);
  await btn(page, "가로 늘리기").tap(); await btn(page, "가로 늘리기").tap();
  await btn(page, "면 색칠").tap(); await page.locator('input[type="color"]').fill("#d1495b"); await paint(page);
  const save = btn(page, "저장");
  await save.tap(); await expect(page.getByText("박스를 저장했어요.")).toBeVisible();
  const first = (await readBoxes())[0];
  expect(first.dimensions).toEqual({ width: 4, height: 2, depth: 2 });
  const designs = Object.values(first.faces ?? {});
  expect(designs.some((d) => d.color === "#d1495b")).toBe(true);
  expect(designs.some((d) => d.strokes.some((stroke) => stroke.color === "#1d4ed8" && stroke.points.length >= 2))).toBe(true);
  await btn(page, "작업대 닫기").tap(); await btn(page, "내 박스 꾸미기").tap();
  const reopened = (await readBoxes())[0];
  expect(reopened.id).toBe(first.id); expect(reopened.faces).toEqual(first.faces);
  await btn(page, "가로 줄이기").tap(); await save.tap();
  const edited = await readBoxes();
  expect(edited).toHaveLength(2); expect(edited[0].id).toBe(first.id);
  expect(edited[0].dimensions.width).toBe(3); expect(edited[0].faces).toEqual(first.faces);
});

// prettier-ignore
test("B3: 박스 꾸미기 저장은 공방 완료 효과를 다시 띄우지 않는다", async ({ page }) => {
  await openBoxEditorFixture(page);
  await btn(page, "저장").tap(); await expect(page.getByText("박스를 저장했어요.")).toBeVisible();
  await expect(page.locator('[data-celebration="complete"]')).toHaveCount(0);
});

// prettier-ignore
test("B3: 마지막 필수 문항의 정답 설명과 첫 완료 효과", async ({ page }) => {
  const student = await enter(page, "FACES", { topics: ["FACES"], omit: "FACES" }); const activity = area(page, "FACES");
  await expect(activity).toHaveAttribute("data-step", "faces-select");
  await answerFaceRelation(page);
  await expect(activity.getByTestId("faces-submit")).toHaveCount(0);
  const feedback = page.getByRole("status", { name: "결과 확인" });
  await expect(feedback).toContainText("정답입니다");
  await expectCenteredCorrect(page);
  const explanation = page.locator(".feedback-explanation");
  await expect(explanation).toHaveText("두 밑면과 수직으로 만나는 나머지 네 면이 옆면이에요.");
  await expect(explanation).toHaveCSS("text-align", "center");
  expect(await page.locator(".village").evaluate((el) => getComputedStyle(el, "::after").animationName)).toContain("village-study-edge");
  await feedback.getByRole("button", { name: "확인" }).tap();
  await expectWorkshopRewardBoxes(page, "FACES");
  await student.returnToDoor("FACES"); await student.reopenWorkshop("FACES");
  await expect(workshopResult(page)).toHaveCount(0);
  await expect(page.getByText("획득한 박스는 작품 전시장에서 꾸밀 수 있어요.")).toBeVisible();
});

// prettier-ignore
test("B4: 완료한 작업대는 재방문해 복습과 박스 수정을 유지한다", async ({ page }) => {
  const seedParts = [{ id: "seed-cube", dimensions: { width: 3, height: 3, depth: 3 }, faces: { front: { color: "#d1495b", strokes: [{ color: "#1d4ed8", points: [{ x: 0.2, y: 0.3 }, { x: 0.7, y: 0.3 }] }] } } }];
  const student = await enter(page, "SOLID", { topics: ["SOLID", "SKETCH", "FACES"], parts: seedParts });
  for (const topic of ["SOLID", "SKETCH", "FACES"] as const) {
    if (topic !== "SOLID")
      await expect(async () => student.openWorkshop(topic)).toPass({ timeout: 150_000, intervals: [1000, 2000, 5000] });
    const activity = area(page, topic);
    if (topic !== "SOLID") {
      await expect(activity.getByTestId("topic-complete")).toBeVisible();
      await expect(activity.locator('[data-celebration="complete"]')).toHaveCount(0);
      await expect(page.getByText("획득한 박스는 작품 전시장에서 꾸밀 수 있어요.")).toBeVisible();
    }
    if (topic === "SOLID") await expect(page.getByRole("heading", { name: "박스 2개 획득" })).toBeVisible();
    await expect(page.getByText("자유 제작 박스 열기")).toHaveCount(0);
    expect((await parts(page)).map((part) => part.id)).toEqual(["seed-cube"]);
    await student.returnToDoor(topic);
  }
});

// prettier-ignore
test("B4: 저장한 전개도는 재방문에서 수정 저장된다", async ({ page }) => {
  const student = await enter(page, "NET-C", {});
  await verifyNetWorkshopFlow(page, "NET-C");
  const memberId = await activeMemberId(page);
  const savedLayout = (await readExhibits(page, memberId))["NET-C"] as {
    faces?: { id: string; size: { width: number; height: number }; quarterTurns: number }[];
  };
  const face = savedLayout.faces?.[0];
  if (!face) throw new Error("SAVED_NET_FACE_MISSING");
  expect(savedLayout.faces?.filter(({ id }) => id === face.id)).toHaveLength(1);
  expect(face.size.width).toBe(face.size.height);

  await student.returnToDoor("NET-C"); await student.reopenWorkshop("NET-C");
  const activity = area(page, "NET-C");
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  await page.getByRole("button", { name: "전개도 작품 수정" }).tap();
  const editor = page.locator(".workshop-net-editor");
  await expect(editor.getByTestId("net-editor-review")).toBeVisible();
  const board = page.locator(
    `.workshop-topic-visual g.net-board[data-face-id="${face.id}"]`,
  );
  await expect(board).toHaveCount(1);
  await expect(board).toHaveAttribute("data-rot", String(face.quarterTurns * 90));
  await board.locator("rect.net-face-shape").tap();
  const rotate = page.locator("aside.workbench-panel [data-board-action=\"rotate\"]");
  await expect(rotate).toBeEnabled();
  await rotate.tap();
  const updatedTurns = (face.quarterTurns + 1) % 4;
  await expect(board).toHaveAttribute("data-rot", String(updatedTurns * 90));
  await editor.getByTestId("net-editor-save").tap();
  await expect(editor.getByTestId("net-editor-complete")).toBeVisible();
  const savedFace = ((await readExhibits(page, memberId))["NET-C"] as {
    faces?: { id: string; quarterTurns: number }[];
  }).faces?.find(({ id }) => id === face.id);
  expect(savedFace?.quarterTurns).toBe(updatedTurns);
});
