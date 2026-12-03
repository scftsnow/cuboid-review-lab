import {
  type APIResponse,
  expect,
  test,
  type Page,
  type Response,
} from "@playwright/test";
import {
  isValidProgressMemberId,
  progressStorageKey,
} from "../../src/progress/progressStorageKey";
import { readWorkshopRewardLedger } from "../../src/progress/workshopRewardInventory";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";
import { createVillageTouchStudent } from "./villageTouchStudent";
import { observeClassroomPresence } from "./classroomPresenceFrames";
import { verifyWorkshopPartTouches } from "./workshopPartTouch";
import { expectWorkshopRewardBoxes } from "./workshopRewardBoxes";
import { expectCenteredCorrect } from "./workshopResult";
const solidRule = findRewardRuleByTopic("SOLID");
if (solidRule === null) throw new Error("SOLID_REWARD_RULE_MISSING");
const solidPart = solidRule.parts[0];
if (solidPart === undefined || solidRule.parts.length !== 2)
  throw new Error("SOLID_REWARD_PART_INVALID");
const solidRewardId = solidPart.id;
// prettier-ignore
test.use({ reducedMotion: "reduce", deviceScaleFactor: 1, launchOptions: { args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
// prettier-ignore
test.skip(({ browserName }) => browserName !== "chromium", "Uses Chromium CDP to hold the touch joystick.");
// prettier-ignore
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
// prettier-ignore
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
// prettier-ignore
async function checkExplanation(page: Page, act: () => Promise<unknown>, text: string, marker?: string) {
  const explanation = page.locator(".feedback-explanation");
  const checks: Promise<void>[] = [expect(explanation).toHaveText(text), expect(explanation).toHaveCSS("text-align", "center")];
  if (marker !== undefined) checks.push(expect(page.getByText(marker, { exact: true })).toBeVisible());
  await act(); await Promise.all(checks); await expectCenteredCorrect(page);
}
// prettier-ignore
async function readAcceptedClassroom(response: APIResponse | Response) {
  expect(response.ok()).toBe(true); const body: unknown = await response.json();
  const id = (body as { id?: unknown }).id; const className = (body as { className?: unknown }).className;
  if (!isValidProgressMemberId(id) || typeof className !== "string" || !className) throw new Error("SOLID_MEMBER_ID_INVALID");
  return { memberId: id, className };
}
// prettier-ignore
async function openStudentWorkshop(page: Page) {
  const presence = observeClassroomPresence(page);
  const villagePosePromise = presence.waitForPose(
    (pose) => pose.area === "village" && pose.x === 0 && pose.z === 20,
    30_000,
  );
  try {
    const joined = page.waitForResponse((response) =>
      response.url().includes("/api/classroom/join") && response.request().method() === "POST");
    const student = await createVillageTouchStudent(page);
    const { memberId, className } = await readAcceptedClassroom(await joined);
    const villagePose = await villagePosePromise;
    expect(villagePose).toMatchObject({ area: "village", x: 0, z: 20 });
    const workshopPosePromise = presence.waitForPose(
      (pose) =>
        pose.area === "workshop" && pose.x === 0 && pose.z === 4.45,
      120_000,
    );
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try { await student.openWorkshop("SOLID"); break; }
      catch (error) { if (attempt === 2) throw error; }
    }
    const workshopPose = await workshopPosePromise;
    expect(workshopPose).toMatchObject({ area: "workshop", x: 0, z: 4.45 });
    return { memberId, className, student };
  } finally {
    presence.dispose();
  }
}
// prettier-ignore
type StoredQuiz = { lastResult: { correct: boolean } | null; everAcknowledged: boolean };
// prettier-ignore
async function storedQuizzes(page: Page, member: string) {
  const raw = await page.evaluate((key) => localStorage.getItem(key), progressStorageKey(member));
  if (raw === null) return {} as Record<string, StoredQuiz>;
  const snapshot = JSON.parse(raw) as { topicStates?: { SOLID?: { quizzes?: Record<string, StoredQuiz> } } };
  return snapshot.topicStates?.SOLID?.quizzes ?? {};
}
// prettier-ignore
async function rewardLedger(page: Page, member: string) {
  const entries: Record<string, string> = await page.evaluate(() => Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => { const key = localStorage.key(index)!; return [key, localStorage.getItem(key) ?? ""] as [string, string]; })));
  const storage = { getItem: (key: string) => entries[key] ?? null, setItem: (key: string, value: string) => { entries[key] = value; }, removeItem: (key: string) => { delete entries[key]; }, clear: () => {}, key: (index: number) => Object.keys(entries)[index] ?? null, length: Object.keys(entries).length } as Storage;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  try { return readWorkshopRewardLedger(member); }
  finally { if (previous) Object.defineProperty(globalThis, "localStorage", previous); else Reflect.deleteProperty(globalThis, "localStorage"); }
}
// prettier-ignore
async function expectSolidReward(page: Page, member: string, count: number) {
  const ledger = await rewardLedger(page, member);
  const awarded = ledger.rewardIds.filter((id) => id === solidRewardId);
  const designed = ledger.parts.some((part) => part.id === solidRewardId && part.dimensions.width === solidPart.dimensions.width && part.dimensions.height === solidPart.dimensions.height && part.dimensions.depth === solidPart.dimensions.depth);
  expect(ledger.count).toBe(count); expect(awarded).toHaveLength(count > 0 ? 1 : 0); expect(designed).toBe(count === 2);
}
// prettier-ignore
async function expectRequiredQuizzes(page: Page, member: string) {
  const quizzes = await storedQuizzes(page, member);
  for (const quizId of solidRule!.requiredQuizIds) { expect(quizzes[quizId]?.lastResult?.correct).toBe(true); expect(quizzes[quizId]?.everAcknowledged).toBe(true); }
}
// prettier-ignore
test("1번 공방에서 네 도형을 분류하고 부위와 개수를 푼다", async ({ page }, info) => {
  test.setTimeout(600_000);
  const { memberId, className, student } = await openStudentWorkshop(page);
  const soloSeed = await page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("boxcraft.workshop.found-parts")));
  expect(soloSeed).toBe(false);
  await expectSolidReward(page, memberId, 0);
  const panel = page.locator("aside.workbench-panel");
  const examples = panel.getByRole("group", { name: "도형 바꾸기" });
  await expect(examples.getByRole("button")).toHaveText(["직육면체", "정육면체"]);
  await expect(button(page, "직육면체")).toHaveAttribute("aria-pressed", "true");
  const descriptions = page.locator(".workbench-controls p");
  await expect(descriptions.first()).toHaveText(/^직육면체는/);
  await expect(descriptions.nth(1)).toHaveText(/^정육면체는/);
  const next = button(page, "다음 활동");
  await expect(next).toBeDisabled();
  await examples.getByRole("button", { name: "정육면체", exact: true }).tap();
  await expect(next).toBeEnabled();
  await next.tap();
  const choices = panel.getByRole("group", { name: "정답 고르기" });
  await expect(choices.getByRole("button")).toHaveText(["직육면체", "정육면체", "그 외"]);
  await expect(examples).toHaveCount(0);
  await expect(button(page, "분류 제출")).toHaveCount(0);
  await choices.getByRole("button", { name: "그 외" }).tap();
  await expect(page.getByText("도형을 다시 살펴보고 골라 보세요.")).toBeVisible(); await button(page, "확인").tap();
  await expect(heading(page, "새 도형 분류하기")).toBeVisible();
  await expect(page.getByText("문제 1 / 4", { exact: true })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" }); await checkExplanation(page, () => choices.getByRole("button", { name: "직육면체", exact: true }).tap(), "직사각형 여섯 면이에요.", "정답입니다"); await button(page, "확인").tap(); await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByText("문제 2 / 4", { exact: true })).toBeVisible();
  const cubeAnswer = choices.getByRole("button", { name: "정육면체", exact: true });
  await cubeAnswer.tap();
  await expect(cubeAnswer).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("알맞은 이름을 하나 더 골라요.", { exact: true })).toBeVisible();
  await cubeAnswer.tap();
  await expect(page.getByText("알맞은 이름을 하나 더 골라요.", { exact: true })).toBeVisible();
  await choices.getByRole("button", { name: "그 외", exact: true }).tap();
  await expect(page.getByText("도형을 다시 살펴보고 골라 보세요.", { exact: true })).toBeVisible(); await button(page, "확인").tap();
  await expect(page.getByText("문제 2 / 4", { exact: true })).toBeVisible();
  const cuboidAnswer = choices.getByRole("button", { name: "직육면체", exact: true });
  await checkExplanation(page, () => cuboidAnswer.tap(), "모든 면이 같은 정사각형이라 정육면체이자 직육면체예요.");
  await expect(choices.locator('button[aria-pressed="true"]')).toHaveCount(2);
  await expectSolidReward(page, memberId, 0); await button(page, "확인").tap();
  for (const [problem, explanation] of [[3, "직사각형 여섯 면이 아니에요."], [4, "삼각형 면이 있는 기둥이에요."]] as const) {
    await expect(page.getByText(`문제 ${problem} / 4`, { exact: true })).toBeVisible();
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.screenshot({ path: info.outputPath(`shape-${problem}.png`) });
    await checkExplanation(page, () => choices.getByRole("button", { name: "그 외", exact: true }).tap(), explanation); await button(page, "확인").tap();
  }
  await expect(heading(page, "구성 요소 찾아 세기")).toBeVisible();
  await expect(button(page, "다음 활동")).toHaveCount(0);
  await page.setViewportSize({ width: 970, height: 593 });
  await page.screenshot({ path: info.outputPath("solid-parts-landscape.png") });
  await expectSolidReward(page, memberId, 0);
  await verifyWorkshopPartTouches(page);
  await expectWorkshopRewardBoxes(page, "SOLID");
  await page.screenshot({ path: info.outputPath("reward-solid-landscape.png") });
  await expectRequiredQuizzes(page, memberId);
  await expectSolidReward(page, memberId, 2);
  await student.returnToDoor("SOLID");
  await student.reopenWorkshop("SOLID");
  await expectWorkshopRewardBoxes(page, "SOLID");
  await expectSolidReward(page, memberId, 2);
  const other = await page.request.post("/api/classroom/join", {
    data: { className, name: "무지개", avatarId: "robot" },
  });
  const { memberId: otherId } = await readAcceptedClassroom(other);
  expect(otherId === memberId).toBe(false);
  await expectSolidReward(page, otherId, 0);
  expect(Object.keys(await storedQuizzes(page, otherId))).toHaveLength(0);
});
