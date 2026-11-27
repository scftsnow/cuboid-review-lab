import { expect, test, type CDPSession, type Page } from "@playwright/test";
import {
  createVillageTouchStudent,
  finishStudentWelcome,
  type VillageTouchStudent,
  type WorkshopTopic,
} from "./villageTouchStudent";
import {
  activeMemberId,
  verifyNetWorkshopFlow,
} from "./villageNetWorkshopFlow";
import { progressStorageKey } from "../../src/progress/progressStorageKey";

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

const anim = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).animationName);

// prettier-ignore
test("B2: 면 색과 터치 획이 같은 부품으로 저장되고 재편집된다", async ({ page }) => {
  const student = await enter(page, "SOLID", { topics: ["SOLID"] });
  await btn(page, "가로 늘리기").tap(); await btn(page, "가로 늘리기").tap();
  await expect(page.getByText("현재 도형", { exact: false })).toContainText("직육면체");
  await btn(page, "면 색칠").tap(); await page.locator('input[type="color"]').fill("#d1495b"); await paint(page);
  const save = page.getByRole("button", { name: /^(저장|수정 저장)$/ });
  await save.tap(); await expect(page.locator('p[role="status"][data-outcome]')).toContainText("직육면체 부품을 저장했어요");
  const first = (await parts(page))[0];
  expect(first.dimensions).toEqual({ width: 5, height: 3, depth: 3 });
  const designs = Object.values(first.faces ?? {});
  expect(designs.some((d) => d.color === "#d1495b")).toBe(true);
  expect(designs.some((d) => d.strokes.some((s) => s.color === "#1d4ed8" && s.points.length >= 2))).toBe(true);
  await student.returnToDoor("SOLID"); await student.reopenWorkshop("SOLID");
  const reopened = (await parts(page))[0];
  expect(reopened.id).toBe(first.id); expect(reopened.faces).toEqual(first.faces);
  await page.getByRole("button", { name: /^직육면체 5×3×3$/ }).tap();
  await btn(page, "면 색칠").tap(); await page.locator('input[type="color"]').fill("#0f766e"); await paint(page); await save.tap();
  const edited = await parts(page);
  expect(edited).toHaveLength(1); expect(edited[0].id).toBe(first.id);
  expect(Object.values(edited[0].faces ?? {}).some((d) => d.color === "#0f766e")).toBe(true);
});

// prettier-ignore
test("B3: 첫 저장은 일반 성공, 두 종류 달성만 전체 완료 효과", async ({ page }) => {
  const student = await enter(page, "SOLID", { topics: ["SOLID"] });
  const save = page.getByRole("button", { name: /^(저장|수정 저장)$/ });
  await save.tap(); await expect(page.locator('p[role="status"][data-outcome]')).toContainText("정육면체 부품을 저장했어요");
  await expect(page.locator('[data-celebration="complete"]')).toHaveCount(0);
  await btn(page, "가로 늘리기").tap(); await save.tap();
  await expect(page.locator('[data-celebration="complete"]')).toBeVisible();
  expect(await anim(page, '[data-celebration="complete"]')).toContain("village-complete-bloom");
  expect(await page.locator('.village[data-stage="study"]').first().evaluate((el) => getComputedStyle(el, "::after").animationName)).toContain("village-study-edge");
  await student.returnToDoor("SOLID"); await student.reopenWorkshop("SOLID");
  await expect(page.locator('[data-celebration="complete"]')).toHaveCount(0);
});

// prettier-ignore
test("B3: 마지막 필수 문항의 정답 설명과 첫 완료 효과", async ({ page }) => {
  const student = await enter(page, "FACES", { topics: ["FACES"], omit: "FACES" }); const activity = area(page, "FACES");
  await expect(activity).toHaveAttribute("data-step", "faces-select");
  const faces = ["fBack", "fFront", "fBottom", "fTop", "fLeft", "fRight"];
  const opposite = (face: string) => faces[faces.indexOf(face) ^ 1] ?? face;
  await activity.getByTestId("base-face-fLeft").tap();
  await activity.getByTestId("parallel-face-option-" + opposite("fLeft")).tap();
  for (const face of faces.filter((id) => id !== "fLeft" && id !== opposite("fLeft"))) await activity.getByTestId("perpendicular-face-option-" + face).tap();
  await activity.getByTestId("faces-submit").tap();
  const feedback = page.getByRole("status", { name: "결과 확인" });
  await expect(feedback).toContainText("정답입니다");
  const explanation = page.locator(".feedback-explanation");
  await expect(explanation).toHaveText("마주 보는 면은 평행하고, 이웃한 면은 수직으로 만나요.");
  await expect(explanation).toHaveCSS("text-align", "center");
  expect(await anim(page, ".feedback-panel--success")).toContain("village-correct-flash");
  expect(await page.locator(".village").evaluate((el) => getComputedStyle(el, "::after").animationName)).toContain("village-study-edge");
  await feedback.getByRole("button", { name: "확인" }).tap();
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  expect(await anim(page, '[data-testid="topic-complete"]')).toContain("village-complete-bloom");
  await student.returnToDoor("FACES"); await student.reopenWorkshop("FACES");
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  await expect(activity.locator('[data-celebration="complete"]')).toHaveCount(0);
});

// prettier-ignore
test("B4: 완료한 작업대는 재방문해 복습과 부품 수정을 유지한다", async ({ page }) => {
  const seedParts = [{ id: "seed-cube", dimensions: { width: 3, height: 3, depth: 3 }, faces: { front: { color: "#d1495b", strokes: [{ color: "#1d4ed8", points: [{ x: 0.2, y: 0.3 }, { x: 0.7, y: 0.3 }] }] } } }];
  const student = await enter(page, "SOLID", { topics: ["SOLID", "SKETCH", "FACES"], parts: seedParts });
  for (const topic of ["SOLID", "SKETCH", "FACES"] as const) {
    if (topic !== "SOLID")
      await expect(async () => student.openWorkshop(topic)).toPass({ timeout: 150_000, intervals: [1000, 2000, 5000] });
    const activity = area(page, topic);
    if (topic === "SOLID") await expect(page.getByText("도형 부품 만들기")).toBeVisible();
    else {
      await expect(activity.getByTestId("topic-complete")).toBeVisible();
      await expect(activity.locator('[data-celebration="complete"]')).toHaveCount(0);
      await page.getByRole("button", { name: topic === "SKETCH" ? "받은 파츠 꾸미기" : "부품 수정" }).tap();
    }
    await expect(page.getByText("자유 제작 부품 열기")).toBeVisible();
    expect((await parts(page)).map((part) => part.id)).toEqual(["seed-cube"]);
    if (topic !== "SOLID") {
      await btn(page, "편집에서 돌아가기").tap();
      await expect(activity.getByTestId("topic-complete")).toBeVisible();
    }
    await student.returnToDoor(topic);
  }
});

// prettier-ignore
test("B4: 저장한 전개도는 재방문에서 수정 저장된다", async ({ page }) => {
  const student = await enter(page, "NET-C", {});
  await verifyNetWorkshopFlow(page, "NET-C");
  await student.returnToDoor("NET-C"); await student.reopenWorkshop("NET-C");
  const activity = area(page, "NET-C");
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  await page.getByRole("button", { name: "전개도 작품 수정" }).tap();
  const editor = page.locator(".workshop-net-editor");
  await expect(editor.getByTestId("net-editor-review")).toBeVisible();
  await page.locator('g.net-board[data-face-id="F1"] rect.net-face-shape').dispatchEvent("click");
  for (let turn = 0; turn < 4; turn += 1) await page.locator('[data-board-action="rotate"]').dispatchEvent("click");
  await editor.getByTestId("net-editor-save").tap();
  await expect(editor.getByTestId("net-editor-complete")).toBeVisible();
});
