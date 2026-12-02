import { expect, test, type Locator, type Page } from "@playwright/test";
import type { CDPSession } from "@playwright/test";
import { VILLAGE_WALK_SPEED } from "../../src/village/villageMotion";
import { workshopWaypoints } from "./villageFountainWalk";
import { observeClassroomPresence } from "./classroomPresenceFrames";
import { finishStudentWelcome } from "./villageTouchStudent";
type Pose = { x: number; z: number; yaw: number };
type Session = { token: string; className: string };
type ProgressRow = {
  name: string;
  workshops: Array<{ topicId: string; confirmedQuizIds: string[] }>;
};
const SOLID_DOOR = "1번 · 직육면체와 정육면체";
const TOPIC_TITLES = [
  "직육면체와 정육면체",
  "겨냥도",
  "면의 성질",
  "정육면체 전개도",
  "직육면체 전개도",
];
// prettier-ignore
const readDoor = (page: Page) => page.locator(".village-action span").evaluateAll(nodes => nodes.map(node => node.textContent?.trim()).find(Boolean) ?? null);
async function touch(
  page: Page,
  cdp: CDPSession,
  center: { x: number; y: number },
  dx: number,
  dy: number,
  wait: number,
  pose?: { current: Pose | null },
  observation?: ReturnType<typeof observeClassroomPresence>,
  touchActive?: { current: boolean },
): Promise<void> {
  const before = pose?.current;
  if (!touchActive || !touchActive.current) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [center],
    });
    if (touchActive) touchActive.current = true;
  }
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: center.x + dx, y: center.y + dy }],
    });
    await page.waitForTimeout(wait);
  } finally {
    if (!touchActive)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
  }
  if (pose && observation && before) {
    pose.current = await observation.waitForPose(
      (next) =>
        next.area === "village" &&
        (Math.hypot(next.x - before.x, next.z - before.z) > 0.001 ||
          Math.abs(next.yaw - before.yaw) > 0.001),
    );
  }
}
async function enterSolidWorkshop(
  page: Page,
  pose: { current: Pose | null },
  observation: ReturnType<typeof observeClassroomPresence>,
): Promise<Locator> {
  const joystick = page.getByRole("group", { name: "이동 조이스틱" });
  const cdp = await page.context().newCDPSession(page);
  const box = await joystick.boundingBox();
  if (!box) throw new Error("이동 조이스틱을 찾지 못했어요.");
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const door = { title: SOLID_DOOR, x: 0, z: -11.85 };
  const touchActive = { current: false };
  const move = (dx: number, dy: number, wait: number) =>
    touch(page, cdp, center, dx, dy, wait, pose, observation, touchActive);
  try {
    for (const [x, z] of workshopWaypoints(pose.current!, door)) {
      for (let i = 0; i < 38; i += 1) {
        if ((await readDoor(page)) === SOLID_DOOR) break;
        const here = pose.current!;
        const [dx, dz] = [x - here.x, z - here.z];
        const distance = Math.hypot(dx, dz);
        if (distance < 1.35) break;
        const heading = Math.atan2(dx, dz);
        const error = Math.atan2(
          Math.sin(heading - here.yaw),
          Math.cos(heading - here.yaw),
        );
        if (Math.abs(error) > 0.6) {
          const strength = Math.min(
            37,
            Math.max(12, Math.round(Math.abs(error) * 44)),
          );
          await move(error > 0 ? -strength : strength, 0, 260);
        } else {
          const steer = -Math.max(-18, Math.min(18, error * 30));
          const wait = Math.min(
            1050,
            Math.max(125, ((distance - 0.18) / VILLAGE_WALK_SPEED) * 1000 + 45),
          );
          await move(steer, -42, wait);
        }
      }
    }
  } finally {
    if (touchActive.current) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }
  }
  await expect(page.locator(".village-action span")).toContainText(SOLID_DOOR);
  await page.getByRole("button", { name: "들어가기" }).tap();
  const bench = page.getByRole("button", { name: "작업대 열기" });
  for (let i = 0; i < 16 && !(await bench.isVisible()); i += 1)
    await touch(page, cdp, center, 0, -42, 560);
  await cdp.detach();
  await bench.tap();
  return page.locator("aside.workbench-panel");
}

test.use({ screenshot: "only-on-failure", trace: "off", video: "off" });
test.describe("교사 진행도 팝업", () => {
  test.skip(({ browserName }) => browserName !== "chromium");
  test("같은 학급 학생의 실제 공방 progress를 터치로 확인한다", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      deviceScaleFactor: 1,
      hasTouch: true,
      reducedMotion: "reduce",
      viewport: { width: 1180, height: 820 },
    });
    const teacherPage = await context.newPage();
    const studentPage = await context.newPage();
    teacherPage.setDefaultTimeout(45_000);
    studentPage.setDefaultTimeout(45_000);
    const className = "검" + Date.now().toString(36).slice(-6);
    await teacherPage.goto("/teacher/");
    await teacherPage.getByRole("button", { name: "시작하기" }).tap();
    await teacherPage.getByLabel("학급 이름", { exact: true }).fill(className);
    await teacherPage.getByRole("button", { name: "다음", exact: true }).tap();
    await teacherPage.getByLabel("이름", { exact: true }).fill("선생");
    const [teacherCreate] = await Promise.all([
      teacherPage.waitForResponse(
        (response) =>
          response.url().endsWith("/api/classroom/create") &&
          response.request().method() === "POST",
      ),
      teacherPage.getByRole("button", { name: "선택", exact: true }).tap(),
    ]);
    const teacherSession = (await teacherCreate.json()) as Session;
    expect(teacherSession.className).toBe(className);
    const trigger = teacherPage.getByRole("button", { name: "학생 진행도" });
    await expect(trigger).toBeVisible();
    const box = await trigger.boundingBox();
    expect(box?.y).toBeLessThan(160);
    expect(box!.x + box!.width).toBeGreaterThan(900);
    await trigger.tap();
    const dialog = teacherPage.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText("같은 학급에 학생이 아직 없어요."),
    ).toBeVisible();
    const observation = observeClassroomPresence(studentPage);
    studentPage.once("close", () => observation.dispose());
    const pose = { current: null as Pose | null, touchActive: false };
    await studentPage.goto("/student/");
    await studentPage.getByRole("button", { name: "시작하기" }).tap();
    await studentPage.getByLabel("학급 이름", { exact: true }).fill(className);
    await studentPage.getByRole("button", { name: "다음", exact: true }).tap();
    await studentPage.getByLabel("이름", { exact: true }).fill("나래");
    const [studentJoin] = await Promise.all([
      studentPage.waitForResponse(
        (response) =>
          response.url().endsWith("/api/classroom/join") &&
          response.request().method() === "POST",
      ),
      studentPage.getByRole("button", { name: "선택", exact: true }).tap(),
    ]);
    const studentSession = (await studentJoin.json()) as Session;
    expect(studentSession.token).not.toBe(teacherSession.token);
    expect(
      studentPage.getByRole("button", { name: "학생 진행도" }),
    ).toHaveCount(0);
    await finishStudentWelcome(studentPage);
    const firstPose = await observation.waitForPose(
      (frame) => frame.area === "village",
    );
    pose.current = { x: firstPose.x, z: firstPose.z, yaw: firstPose.yaw };
    expect(pose.current).not.toBeNull();
    const panel = await enterSolidWorkshop(studentPage, pose, observation);
    await observation.waitForPose((frame) => frame.area === "workshop");
    const row = dialog.locator("li", { has: teacherPage.getByText("나래") });
    await expect(row).toBeVisible();
    await row.getByText("세부 단계 보기").tap();
    await expect(row.locator("tbody tr")).toHaveCount(5);
    await expect(row.locator("tbody tr").first()).toContainText(
      TOPIC_TITLES[0],
    );
    await expect(row).toContainText(TOPIC_TITLES[4]);
    await panel.getByRole("button", { name: "다음 활동" }).tap();
    await expect(panel).toContainText("새 도형 분류하기");
    await expect(row).toContainText("직육면체와 정육면체 구분하기", {
      timeout: 15_000,
    });
    const read = await teacherPage.request.post(
      "/api/classroom/progress-read",
      { data: { token: teacherSession.token } },
    );
    expect(read.ok()).toBeTruthy();
    const progress = (await read.json()) as { students: ProgressRow[] };
    const student = progress.students.find((item) => item.name === "나래");
    const solid = student?.workshops.find((item) => item.topicId === "SOLID");
    expect(solid).toBeDefined();
    const solidText = await row.innerText();
    const check = /확인 (\d+)\/(\d+)/.exec(solidText);
    expect(check).not.toBeNull();
    expect(Number(check![1])).toBe(solid!.confirmedQuizIds.length);
    await expect(row).toContainText(
      "확인 " + solid!.confirmedQuizIds.length + "/" + check![2],
    );
    const otherName = "다른" + Date.now().toString(36).slice(-5);
    const otherCreate = await teacherPage.request.post(
      "/api/classroom/create",
      { data: { className: otherName, name: "다른 선생", avatarId: "hero" } },
    );
    expect(otherCreate.ok()).toBeTruthy();
    const otherSession = (await otherCreate.json()) as Session;
    const otherRead = await teacherPage.request.post(
      "/api/classroom/progress-read",
      { data: { token: otherSession.token } },
    );
    expect(otherRead.ok()).toBeTruthy();
    const otherProgress = (await otherRead.json()) as {
      students: ProgressRow[];
    };
    expect(otherProgress.students.map((item) => item.name)).not.toContain(
      "나래",
    );
    await dialog.getByRole("button", { name: "닫기" }).tap();
    await expect(dialog).toBeHidden();
    observation.dispose();
    await context.close();
  });
});
