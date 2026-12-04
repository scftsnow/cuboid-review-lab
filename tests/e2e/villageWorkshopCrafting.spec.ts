import { expect, test, type Page } from "@playwright/test";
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
import { expectWorkshopRewardBoxes } from "./workshopRewardBoxes";
import type { NetLayout } from "../../src/geometry/netLayout";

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
  await expect(page.getByText("획득한 박스는 작품을 만들 때 사용할 수 있어요.")).toBeVisible();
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
      await expect(page.getByText("획득한 박스는 작품을 만들 때 사용할 수 있어요.")).toBeVisible();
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
  const savedLayout = (await readExhibits(page))["NET-C"] as NetLayout;
  const face = savedLayout.faces[0]!;

  await student.returnToDoor("NET-C"); await student.reopenWorkshop("NET-C");
  const activity = area(page, "NET-C");
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  await page.getByRole("button", { name: "전개도 작품 수정" }).tap(); const editor = page.locator(".workshop-net-editor");
  await expect(editor.getByTestId("net-editor-review")).toBeVisible();
  const board = page.locator(`.workshop-topic-visual g.net-board[data-face-id="${face.id}"]`);
  await board.locator("rect.net-face-shape").tap();
  await page.locator("aside.workbench-panel [data-board-action=\"rotate\"]").tap();
  const updatedTurns = (face.quarterTurns + 1) % 4; await expect(board).toHaveAttribute("data-rot", String(updatedTurns * 90));
  await editor.getByTestId("net-editor-save").tap();
  await expect(editor.getByTestId("net-editor-complete")).toBeVisible();
  const savedFace = ((await readExhibits(page))["NET-C"] as NetLayout).faces.find(({ id }) => id === face.id);
  expect(savedFace?.quarterTurns).toBe(updatedTurns);
});
