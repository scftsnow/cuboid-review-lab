import { expect, test, type Page } from "@playwright/test";
import { Vector3 } from "three";
import { verifySketchWorkshopFlow } from "./villageSketchWorkshopFlow";
import { progressStorageKey } from "../../src/progress/progressStorageKey";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";
import { createVillageCamera } from "../../src/village/villageCamera";
import { benchSurface } from "../../src/village/workshopRoom";
import {
  activeMemberId,
  verifyNetWorkshopFlow,
} from "./villageNetWorkshopFlow";
import {
  createVillageTouchStudent,
  finishStudentWelcome,
  type VillageTouchStudent,
  type WorkshopTopic,
} from "./villageTouchStudent";
test.use({
  reducedMotion: "reduce",
  viewport: { width: 820, height: 1180 },
  deviceScaleFactor: 1,
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});
test.skip(({ browserName }) => browserName !== "chromium", "CDP only");
test.setTimeout(300_000);
type Student = VillageTouchStudent;
type Run = (page: Page, memberId: string) => Promise<void>;
type Pair = readonly [string, string];
function door(order: number, title: string, step: string) {
  return { label: order + "번 · " + title, title, step };
}
const DOORS = {
  SOLID: door(1, "직육면체와 정육면체", "solid-intro"),
  SKETCH: door(2, "겨냥도", "sketch-full"),
  FACES: door(3, "면의 성질", "faces-select"),
  "NET-C": door(4, "정육면체 전개도", "net-c-build"),
  "NET-R": door(5, "직육면체 전개도", "net-r-build"),
} as const;
function quizIds(topic: WorkshopTopic): string[] {
  if (topic === "FACES") return ["faces-base-check", "faces-relation-check"];
  const prefix = topic.toLowerCase();
  return [prefix + "-partial-check", prefix + "-full-check"];
}
const MEMBER_REWARD_KEY = "boxcraft.workshop.rewards.v1.member.";
const rewardIds = (topic: WorkshopTopic) =>
  findRewardRuleByTopic(topic)?.parts.map((part) => part.id) ?? [];
async function expectRewards(page: Page, id: string, want: readonly string[]) {
  const ids = await page.evaluate((k) => {
    const v: unknown = JSON.parse(localStorage.getItem(k) ?? "[]")?.rewardIds;
    return Array.isArray(v)
      ? v.filter((reward): reward is string => typeof reward === "string")
      : [];
  }, MEMBER_REWARD_KEY + id);
  expect(ids, "reward count").toHaveLength(want.length);
  expect([...new Set(ids)].sort(), "reward IDs").toEqual([...want].sort());
}
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const region = (page: Page, topic: WorkshopTopic) =>
  page.locator(
    topic === "SOLID"
      ? "aside.workbench-panel"
      : `section[aria-label="주제 학습"][data-topic="${topic}"]`,
  );
// prettier-ignore
const openWorkshop = (student: Student, topic: WorkshopTopic) =>
  expect(() => student.openWorkshop(topic)).toPass({ timeout: 150_000, intervals: [1000, 2000, 5000] });
async function expectResumed(
  page: Page,
  student: Student,
  topic: WorkshopTopic,
  memberId: string,
): Promise<void> {
  await page.reload({ waitUntil: "domcontentloaded" });
  await button(page, "시작하기").tap();
  const className = page.getByLabel("학급 이름", { exact: true });
  expect(await className.inputValue()).toBeTruthy();
  await button(page, "다음").tap();
  const name = page.getByLabel("이름", { exact: true });
  expect(await name.inputValue()).toBeTruthy();
  const presence = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/classroom/presence"),
    { timeout: 35_000 },
  );
  await button(page, "선택").tap();
  await finishStudentWelcome(page);
  expect((await activeMemberId(page)) === memberId, "member").toBe(true);
  const joystick = page.getByRole("group", { name: "이동 조이스틱" });
  await joystick.waitFor({ timeout: 35_000 });
  await presence;
  await openWorkshop(student, topic);
  const activity = region(page, topic);
  await expect(activity).toHaveAttribute("data-step", DOORS[topic].step);
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  const saved = await page.evaluate(
    (key) => localStorage.getItem(key) ?? "",
    progressStorageKey(memberId),
  );
  expect(saved.includes(topic), "topic").toBe(true);
  for (const q of quizIds(topic)) expect(saved.includes(q), q).toBe(true);
  await expectRewards(page, memberId, rewardIds(topic));
}
async function scenario(page: Page, topic: WorkshopTopic, run: Run) {
  const student = await createVillageTouchStudent(page);
  const memberId = await activeMemberId(page);
  await expectRewards(page, memberId, []);
  await openWorkshop(student, topic);
  await expect(page.locator("aside.workbench-panel")).toBeInViewport();
  await run(page, memberId);
  await expectRewards(page, memberId, rewardIds(topic));
  await student.returnToDoor(topic);
  await student.reopenWorkshop(topic);
  const step = DOORS[topic].step;
  await expect(region(page, topic)).toHaveAttribute("data-step", step);
  await expectResumed(page, student, topic, memberId);
}
async function sketchFlow(page: Page, memberId: string) {
  await verifySketchWorkshopFlow(page, () => expectRewards(page, memberId, []));
  const color = "#347b95";
  await button(page, "면 색칠").tap();
  await page.getByLabel("색상", { exact: true }).fill(color);
  const canvas = await page.locator("canvas.village-canvas").boundingBox();
  if (!canvas) throw new Error("Workshop preview has no canvas");
  const view = createVillageCamera();
  view.resize(canvas.width, canvas.height, false);
  view.update(new Vector3(), 0, "study", 1);
  view.camera.updateMatrixWorld();
  const center = benchSurface.clone();
  center.y += 0.91;
  center.project(view.camera);
  const x = canvas.x + ((1 + center.x) * canvas.width) / 2;
  const y = canvas.y + ((1 - center.y) * canvas.height) / 2;
  await page.touchscreen.tap(x, y);
  const brush = "#e36524";
  await button(page, "그리기").tap();
  await page.getByLabel("색상", { exact: true }).fill(brush);
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: x - 12, y }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x - 37, y: y + 16 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await touch.detach();
  }
  await button(page, "저장").tap();
  await expect(
    page.getByText("파츠를 저장했어요.", { exact: true }),
  ).toBeVisible();
  const part = await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    return value.parts?.find(
      (item: { id: string }) => item.id === "boxcraft-fountain-part-2",
    );
  }, MEMBER_REWARD_KEY + memberId);
  expect(Object.values(part.faces)).toContainEqual(
    expect.objectContaining({
      color,
      strokes: expect.arrayContaining([
        expect.objectContaining({ color: brush, points: expect.any(Array) }),
      ]),
    }),
  );
}
const FACES = ["fBack", "fFront", "fBottom", "fTop", "fLeft", "fRight"];
const opposite = (face: string) => FACES[FACES.indexOf(face) ^ 1] ?? face;
async function answerFaces(
  page: Page,
  memberId: string,
  base: string,
  pair: Pair,
) {
  const activity = region(page, "FACES");
  const baseButton = activity.getByTestId("base-face-" + base);
  const status = activity.getByRole("status", { name: "결과 확인" });
  const wrongFirst = base === "fTop";
  await baseButton.tap();
  if (wrongFirst) {
    await activity.getByTestId("faces-submit").tap();
    await expect(status).toContainText("다시 생각해 보세요");
    await expectRewards(page, memberId, []);
    await status.getByRole("button", { name: "다시 하기" }).tap();
    await baseButton.tap();
  }
  await activity.getByTestId(pair[0] + "-face-option-" + opposite(base)).tap();
  for (const face of FACES.filter((id) => id !== base && id !== opposite(base)))
    await activity.getByTestId(pair[1] + "-face-option-" + face).tap();
  await activity.getByTestId("faces-submit").tap();
  await expect(status).toContainText("정답입니다");
  await status.getByRole("button", { name: "확인" }).tap();
}
async function facesFlow(page: Page, memberId: string): Promise<void> {
  const activity = region(page, "FACES");
  const rows = [
    ["faces-find", "fTop", "opposite", "side"],
    ["faces-select", "fLeft", "parallel", "perpendicular"],
  ] as const;
  for (const [step, base, first, second] of rows) {
    let attempt = 0;
    while (attempt++ < 8 && (await activity.getAttribute("data-step")) !== step)
      await button(page, "다음 활동").tap();
    await expect(activity).toHaveAttribute("data-step", step);
    await answerFaces(page, memberId, base, [first, second]);
  }
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
}
const flows: Record<Exclude<WorkshopTopic, "SOLID">, Run> = {
  SKETCH: sketchFlow,
  FACES: facesFlow,
  "NET-C": (page, id) => verifyNetWorkshopFlow(page, "NET-C", id),
  "NET-R": (page, id) => verifyNetWorkshopFlow(page, "NET-R", id),
};
for (const [topic, run] of Object.entries(flows))
  test(`${topic} 공방 활동과 복습`, ({ page }) =>
    scenario(page, topic as WorkshopTopic, run));
// prettier-ignore
test("WV: 다섯 문 접근과 공방 복귀", async ({ page }) => {
  const student = await createVillageTouchStudent(page);
  for (const topic of Object.keys(DOORS) as WorkshopTopic[]) {
    await student.openWorkshop(topic);
    await expect(region(page, topic)).toContainText(DOORS[topic].title);
    await student.returnToDoor(topic);
    await expect(page.locator(".village-action span")).toHaveText(DOORS[topic].label);
  }
});
