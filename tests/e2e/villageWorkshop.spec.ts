import {
  type APIResponse,
  expect,
  test,
  type CDPSession,
  type Page,
  type Response,
} from "@playwright/test";
import {
  isValidProgressMemberId,
  progressStorageKey,
} from "../../src/progress/progressStorageKey";
import { readWorkshopRewardLedger } from "../../src/progress/workshopRewardInventory";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";
import { observeVillagePose, walkToFirstWorkshop } from "./villageFountainWalk";
import { verifyWorkshopPartTouches } from "./workshopPartTouch";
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
const alert = (page: Page, text: string) => expect(page.getByRole("alert")).toContainText(text);
// prettier-ignore
async function checkExplanation(page: Page, act: () => Promise<unknown>, text: string, marker?: string) {
  const explanation = page.locator(".feedback-explanation");
  const checks: Promise<void>[] = [
    expect(explanation).toHaveText(text),
    expect(explanation).toHaveCSS("text-align", "center"),
  ];
  if (marker !== undefined)
    checks.push(expect(page.getByText(marker, { exact: true })).toBeVisible());
  await act();
  await Promise.all(checks);
  await expectCenteredCorrect(page);
}
// prettier-ignore
async function expectWelcomeNotice(page: Page, title: string, body: string) {
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  await expect(dialog).toBeVisible();
  await expect(heading(page, title)).toBeVisible();
  await expect(dialog.locator("p")).toHaveText(body);
  await expect(page.getByRole("group", { name: "이동 조이스틱", exact: true })).toHaveCount(0);
}
// prettier-ignore
async function walkTo(page: Page, cdp: CDPSession, action: string) {
  const stick = page.getByRole("group", { name: "이동 조이스틱" });
  await expect(stick).toBeVisible();
  const rect = (await stick.boundingBox())!;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await touch("touchStart", [{ x, y }]);
  try {
    await touch("touchMove", [{ x, y: y - 42 }]);
    await button(page, action).waitFor({ timeout: 55_000 });
  } finally {
    await touch("touchEnd", []);
  }
  await button(page, action).tap();
}
// prettier-ignore
async function readMemberId(response: APIResponse | Response): Promise<string> {
  expect(response.ok()).toBe(true); const body: unknown = await response.json();
  const id = (body as { id?: unknown }).id; if (!isValidProgressMemberId(id)) throw new Error("SOLID_MEMBER_ID_INVALID");
  return id;
}
// prettier-ignore
async function openStudentWorkshop(page: Page) {
  const className = `공${Date.now().toString(36).slice(-7)}`;
  const classroom = await page.request.post("/api/classroom/create", {
    data: { className, name: "모래", avatarId: "robot" },
  });
  await expect(classroom).toBeOK();
  await page.goto("/student/");
  await button(page, "시작하기").tap({ timeout: 35_000 });
  const classroomInput = page.getByLabel("학급 이름", { exact: true });
  await classroomInput.fill("가나다라마바사아자");
  await button(page, "다음").tap();
  await alert(page, "8자까지");
  await classroomInput.fill(className);
  await button(page, "다음").tap();
  const nameInput = page.getByLabel("이름", { exact: true });
  await nameInput.fill("가나다라마바사아자");
  await button(page, "선택").tap();
  await alert(page, "8자까지");
  await nameInput.fill("모래");
  await button(page, "선택").tap();
  await alert(page, "같은 이름");
  const joined = page.waitForResponse((response) =>
    response.url().includes("/api/classroom/join") && response.request().method() === "POST");
  await nameInput.fill("별빛");
  await button(page, "선택").tap();
  const selectedId = await readMemberId(await joined);
  const cdp = await page.context().newCDPSession(page);
  const pose = observeVillagePose(page);
  await expectWelcomeNotice(page, "마을 소개", "이 마을에는 크기와 모양이 다른 상자 블록으로 작품을 만드는 공방들이 있어요.");
  await button(page, "다음").tap();
  await expectWelcomeNotice(page, "작품 만들기", "공방에서 문제를 해결하며 직육면체 박스를 얻어 보세요. 마음에 드는 색과 그림으로 박스를 꾸며 나만의 작품을 만들고, 마을 중앙의 명예의 전당에 등록해 봐요!");
  await expect(button(page, "마을 둘러보기")).toHaveCount(0);
  await button(page, "다음").tap();
  await expectWelcomeNotice(page, "첫 공방 안내", "마을에는 공방이 다섯 곳 있어요. 먼저, 분수대 뒤쪽의 1번 ‘직육면체와 정육면체’ 공방으로 가볼까요? 화이팅!");
  await expect(page.locator(".village-welcome strong")).toHaveText("1번 ‘직육면체와 정육면체’ 공방");
  await expect(button(page, "다음")).toHaveCount(0);
  await button(page, "마을 둘러보기").tap();
  await walkToFirstWorkshop(page, cdp, pose);
  await walkTo(page, cdp, "작업대 열기");
  return { memberId: selectedId, cdp, className };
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
  const entries: Record<string, string> = await page.evaluate(() => Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => {
    const key = localStorage.key(index)!;
    return [key, localStorage.getItem(key) ?? ""] as [string, string];
  })));
  const storage = {
    getItem: (key: string) => entries[key] ?? null,
    setItem: (key: string, value: string) => { entries[key] = value; },
    removeItem: (key: string) => { delete entries[key]; },
    clear: () => {},
    key: (index: number) => Object.keys(entries)[index] ?? null,
    length: Object.keys(entries).length,
  } as Storage;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  try {
    return readWorkshopRewardLedger(member);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous); else Reflect.deleteProperty(globalThis, "localStorage");
  }
}
// prettier-ignore
async function expectSolidReward(page: Page, member: string, count: number) {
  const ledger = await rewardLedger(page, member);
  const awarded = ledger.rewardIds.filter((id) => id === solidRewardId);
  const designed = ledger.parts.some((part) => part.id === solidRewardId &&
    part.dimensions.width === solidPart.dimensions.width &&
    part.dimensions.height === solidPart.dimensions.height &&
    part.dimensions.depth === solidPart.dimensions.depth);
  expect(ledger.count).toBe(count);
  expect(awarded).toHaveLength(count > 0 ? 1 : 0);
  expect(designed).toBe(count === 2);
}
// prettier-ignore
async function expectRequiredQuizzes(page: Page, member: string) {
  const quizzes = await storedQuizzes(page, member);
  for (const quizId of solidRule!.requiredQuizIds) {
    expect(quizzes[quizId]?.lastResult?.correct).toBe(true);
    expect(quizzes[quizId]?.everAcknowledged).toBe(true);
  }
}
// prettier-ignore
test("1번 공방에서 네 도형을 분류하고 부위와 개수를 푼다", async ({ page }, info) => {
  test.setTimeout(600_000);
  const { memberId, cdp, className } = await openStudentWorkshop(page);
  const soloSeed = await page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("boxcraft.workshop.found-parts")));
  expect(soloSeed).toBe(false);
  await expectSolidReward(page, memberId, 0);
  const examples = page.getByRole("group", { name: "도형 바꾸기" });
  await expect(examples.getByRole("button")).toHaveText(["직육면체", "정육면체"]);
  await expect(button(page, "직육면체")).toHaveAttribute("aria-pressed", "true");
  const descriptions = page.locator(".workbench-controls p");
  await expect(descriptions.first()).toHaveText(/^직육면체는/);
  await expect(descriptions.nth(1)).toHaveText(/^정육면체는/);
  await button(page, "다음 활동").tap();
  const choices = page.getByRole("group", { name: "정답 고르기" });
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
  await expect(page.locator('.workbench-tools button[aria-pressed="true"]')).toHaveCount(2);
  await expectSolidReward(page, memberId, 0); await button(page, "확인").tap();
  for (const [problem, explanation] of [[3, "직사각형 여섯 면이 아니에요."], [4, "삼각형 면이 있는 기둥이에요."]] as const) {
    await expect(page.getByText(`문제 ${problem} / 4`, { exact: true })).toBeVisible();
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.screenshot({ path: info.outputPath(`shape-${problem}.png`) });
    await checkExplanation(page, () => choices.getByRole("button", { name: "그 외", exact: true }).tap(), explanation); await button(page, "확인").tap();
  }
  await expect(heading(page, "구성 요소 알아보기")).toBeVisible(); await expect(button(page, "다음 활동")).toHaveCount(0);
  await verifyWorkshopPartTouches(page);
  await expect(heading(page, "구성 요소 찾아 세기")).toBeVisible();
  await page.setViewportSize({ width: 970, height: 593 });
  const fields = page.getByRole("form", { name: "구성 요소 개수 입력" });
  await expect(fields.getByRole("textbox")).toHaveCount(3);
  for (const [kind, value] of [["면", "5"], ["모서리", "12"], ["꼭짓점", "8"]]) {
    const input = fields.getByRole("textbox", { name: kind, exact: true });
    await expect(input).toBeVisible();
    await input.fill(value);
  }
  await button(page, "세기 제출").tap();
  await expect(page.getByText("다시 생각해 보세요", { exact: true })).toBeVisible();
  await expect(button(page, "확인")).toHaveCount(0);
  await expectSolidReward(page, memberId, 0);
  await button(page, "다시 하기").tap();
  await fields.getByRole("textbox", { name: "면", exact: true }).fill("6");
  await checkExplanation(page, () => button(page, "세기 제출").tap(), "직육면체는 면 6개, 모서리 12개, 꼭짓점 8개가 있어요.", "정답입니다");
  await expect(button(page, "확인")).toBeVisible();
  await button(page, "확인").tap();
  await expect(heading(page, "박스 2개 획득")).toBeVisible();
  await expectRequiredQuizzes(page, memberId);
  await expectSolidReward(page, memberId, 2);
  await button(page, "작업대 닫기").tap();
  await button(page, "방 나가기").tap();
  await walkTo(page, cdp, "들어가기");
  await walkTo(page, cdp, "작업대 열기");
  await expect(heading(page, "박스 2개 획득")).toBeVisible();
  await expectSolidReward(page, memberId, 2);
  const other = await page.request.post("/api/classroom/join", {
    data: { className, name: "무지개", avatarId: "robot" },
  });
  const otherId = await readMemberId(other);
  expect(otherId === memberId).toBe(false);
  await expectSolidReward(page, otherId, 0);
  expect(Object.keys(await storedQuizzes(page, otherId))).toHaveLength(0);
});
