import { expect, test, type Page } from "@playwright/test";
import { progressStorageKey } from "../../src/progress/progressStorageKey";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";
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
async function openWorkshop(student: Student, topic: WorkshopTopic) {
  await expect(async () => student.openWorkshop(topic)).toPass({
    timeout: 150_000,
    intervals: [1000, 2000, 5000],
  });
}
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
  await expect(region(page, topic)).toBeInViewport();
  await run(page, memberId);
  await expectRewards(page, memberId, rewardIds(topic));
  await student.returnToDoor(topic);
  await student.reopenWorkshop(topic);
  const step = DOORS[topic].step;
  await expect(region(page, topic)).toHaveAttribute("data-step", step);
  await expectResumed(page, student, topic, memberId);
}
const sketch = (page: Page) => region(page, "SKETCH");
const edgeKey = (a: string, b: string) => [a, b].sort().join("|");
const sketchEdge = (page: Page, a: string, b: string) =>
  sketch(page).locator(
    '[data-testid="sketch-edge"][data-edge-key="' + edgeKey(a, b) + '"]',
  );
const sketchStatus = (page: Page) =>
  sketch(page).getByRole("status", { name: "결과 확인" });
const sketchStyle = async (page: Page, style: "solid" | "dashed") =>
  sketch(page)
    .locator('[data-testid="sketch-line-style"][data-style="' + style + '"]')
    .tap();
async function sketchDraw(page: Page, pair: string): Promise<void> {
  const [from, to] = pair.split("-");
  for (const id of [from, to])
    await sketch(page)
      .locator('[data-testid="sketch-point"][data-point-id="' + id + '"]')
      .dispatchEvent("click");
  await expect(sketchEdge(page, from, to)).toHaveCount(1);
}
async function sketchFlow(page: Page, memberId: string): Promise<void> {
  const activity = sketch(page);
  const canvas = activity.locator("canvas");
  const submit = () => activity.getByTestId("sketch-submit").tap();
  const next = () => button(page, "다음 단계").tap();
  const feedback = (name: string) =>
    sketchStatus(page).getByRole("button", { name });
  const before = await canvas.screenshot();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => !(await canvas.screenshot()).equals(before))
    .toBe(true);
  await next();
  const reveal = activity.locator('[data-testid="sketch-reveal"]');
  await reveal.tap();
  await expect(reveal).toHaveAttribute("aria-pressed", "true");
  await next();
  await expect(activity).toHaveAttribute("data-step", "sketch-fix");
  await sketchEdge(page, "p2", "p3").dispatchEvent("click");
  await sketchStyle(page, "solid");
  await next();
  await submit();
  await expect(sketchStatus(page)).toContainText("SKETCH_MISSING_EDGE");
  await expectRewards(page, memberId, []);
  await feedback("다시 하기").tap();
  await sketchStyle(page, "solid");
  await sketchDraw(page, "p4-p1");
  await submit();
  await expect(sketchStatus(page)).toContainText("SKETCH_OK");
  await feedback("계속").tap();
  await sketchStyle(page, "solid");
  const solid = "p1-p2 p2-p3 p3-p4 p4-p1 p1-p5 p2-p6 p3-p7".split(" ");
  for (const pair of solid) await sketchDraw(page, pair);
  await sketchDraw(page, "p5-p6");
  await sketchEdge(page, "p5", "p6").dispatchEvent("click");
  await sketchStyle(page, "dashed");
  const dashed = "p6-p7 p7-p8 p8-p5 p4-p8".split(" ");
  for (const pair of dashed) await sketchDraw(page, pair);
  const edges = sketch(page).locator('[data-testid="sketch-edge"]');
  await expect(edges).toHaveCount(12);
  await submit();
  await expect(sketchStatus(page)).toContainText("SKETCH_OK");
  await feedback("계속").tap();
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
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
  await status.getByRole("button", { name: "계속" }).tap();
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
      await button(page, "다음 단계").tap();
    await expect(activity).toHaveAttribute("data-step", step);
    await answerFaces(page, memberId, base, [first, second]);
  }
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
}
const workshopTest = (title: string, topic: WorkshopTopic, run: Run) =>
  test(title, async ({ page }) => scenario(page, topic, run));
const netC: Run = (page, id) => verifyNetWorkshopFlow(page, "NET-C", id);
const netR: Run = (page, id) => verifyNetWorkshopFlow(page, "NET-R", id);
workshopTest("W2: 겨냥도 공방 경로와 부분·전체 제출", "SKETCH", sketchFlow);
workshopTest("W3: 면의 성질 공방 경로와 두 퀴즈", "FACES", facesFlow);
workshopTest("W4: 정육면체 전개도 공방 경로와 전체 제작", "NET-C", netC);
workshopTest("W5: 직육면체 전개도 공방 경로와 전체 제작", "NET-R", netR);
test("WV: 다섯 문 접근과 공방 복귀", async ({ page }) => {
  const student = await createVillageTouchStudent(page);
  for (const topic of Object.keys(DOORS) as WorkshopTopic[]) {
    const door = DOORS[topic];
    await student.openWorkshop(topic);
    await expect(region(page, topic)).toContainText(door.title);
    await student.returnToDoor(topic);
    await expect(page.locator(".village-action span")).toHaveText(door.label);
  }
});
