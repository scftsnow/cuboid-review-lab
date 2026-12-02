import { expect, test, type Page } from "@playwright/test";
import { finishStudentWelcome } from "./villageTouchStudent";

type Session = { id: string; token: string; className: string };
type WorkSummary = { workId: string; title: string };
type WorkList = { works: WorkSummary[] };
type StudentList = { students: Array<{ id: string; name: string }> };

const part = { id: "box-a", dimensions: { width: 1, height: 2, depth: 1 } };
const placement = {
  id: "place-a",
  partId: "box-a",
  position: { x: 0, y: 0, z: 0 },
  rotation: 0,
};
const workSnapshot = (title: string) => ({
  title,
  parts: [part],
  placements: [placement],
});
const post = async <T>(page: Page, route: string, data: object) => {
  const response = await page.request.post(`/api/classroom/${route}`, { data });
  return { response, body: (await response.json()) as T };
};
test.use({ screenshot: "only-on-failure", trace: "off", video: "off" });
test.describe("교사 학급 관리", () => {
  test.skip(({ browserName }) => browserName !== "chromium");
  test("교사가 현재 학급 이름·작품·학생만 관리한다", async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      hasTouch: true,
      reducedMotion: "reduce",
      viewport: { width: 1180, height: 820 },
    });
    const teacher = await context.newPage();
    const student = await context.newPage();
    teacher.setDefaultTimeout(10_000);
    student.setDefaultTimeout(10_000);
    const suffix = Date.now().toString(36);
    const className = `반${suffix.slice(-5)}`;
    const renamed = `별${suffix.slice(-5)}`;
    const [teacherSessionResponse] = await Promise.all([
      teacher.waitForResponse(
        (response) =>
          response.url().endsWith("/api/classroom/create") &&
          response.request().method() === "POST",
      ),
      (async () => {
        await teacher.goto("/teacher/");
        await teacher.getByRole("button", { name: "시작하기" }).tap();
        await teacher.getByLabel("학급 이름", { exact: true }).fill(className);
        await teacher.getByRole("button", { name: "다음", exact: true }).tap();
        await teacher.getByLabel("이름", { exact: true }).fill("담임 선생님");
        await teacher.getByRole("button", { name: "선택", exact: true }).tap();
      })(),
    ]);
    const teacherSession = (await teacherSessionResponse.json()) as Session;
    const sameRoomStudent = await post<Session>(teacher, "join", {
      className,
      name: "남을 학생",
      avatarId: "hero",
    });
    expect(sameRoomStudent.response.ok()).toBeTruthy();
    const primaryWork = await post<WorkSummary>(teacher, "work-register", {
      token: sameRoomStudent.body.token,
      ...workSnapshot("삭제할 작품"),
    });
    const keptWork = await post<WorkSummary>(teacher, "work-register", {
      token: sameRoomStudent.body.token,
      ...workSnapshot("남길 작품"),
    });
    expect(primaryWork.response.ok()).toBeTruthy();
    expect(keptWork.response.ok()).toBeTruthy();

    const foreignTeacher = await post<Session>(teacher, "create", {
      className: `다른${suffix.slice(-4)}`,
      name: "다른 반 선생님",
      avatarId: "hero",
    });
    const foreignStudent = await post<Session>(teacher, "join", {
      className: foreignTeacher.body.className,
      name: "다른 반 학생",
      avatarId: "hero",
    });
    const foreignWork = await post<WorkSummary>(teacher, "work-register", {
      token: foreignStudent.body.token,
      ...workSnapshot("다른 반 작품"),
    });
    expect(foreignTeacher.response.ok()).toBeTruthy();
    expect(foreignStudent.response.ok()).toBeTruthy();
    expect(foreignWork.response.ok()).toBeTruthy();
    await student.addInitScript(() => {
      const NativeWebSocket = window.WebSocket;
      class ObservedWebSocket extends NativeWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          this.addEventListener("close", (event) => {
            const close = event as CloseEvent;
            window.dispatchEvent(
              new CustomEvent("boxcraft-socket-close", {
                detail: { code: close.code, reason: close.reason },
              }),
            );
          });
        }
      }
      Object.defineProperty(window, "WebSocket", { value: ObservedWebSocket });
    });
    const liveStudent = `강퇴 학생${suffix.slice(-3)}`;
    const pose = { area: "village", x: 0, z: 0, yaw: 0 };
    const socketOpened = student.waitForEvent("websocket", (socket) =>
      socket.url().includes("/api/classroom/"),
    );
    await student.goto("/student/");
    await student.getByRole("button", { name: "시작하기" }).tap();
    await student.getByLabel("학급 이름", { exact: true }).fill(className);
    await student.getByRole("button", { name: "다음", exact: true }).tap();
    await student.getByLabel("이름", { exact: true }).fill(liveStudent);
    const [studentJoinResponse] = await Promise.all([
      student.waitForResponse(
        (response) =>
          response.url().endsWith("/api/classroom/join") &&
          response.request().method() === "POST",
      ),
      student.getByRole("button", { name: "선택", exact: true }).tap(),
    ]);
    const studentSession = (await studentJoinResponse.json()) as Session;
    await finishStudentWelcome(student);
    const presenceSocket = await socketOpened;
    expect(new URL(presenceSocket.url()).hostname).toBe("127.0.0.1");

    const before = await post<StudentList>(teacher, "progress-read", {
      token: teacherSession.token,
    });
    expect(before.response.ok()).toBeTruthy();
    const memberIds = before.body.students.map(({ id }) => id).sort();
    expect(memberIds).toContain(sameRoomStudent.body.id);
    expect(memberIds).toContain(studentSession.id);

    const teacherProgress = teacher.getByRole("button", {
      name: "학생 진행도",
    });
    await teacherProgress.tap();
    const dialog = teacher.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "학급 관리" }),
    ).toBeVisible();
    const management = dialog.locator("section").filter({
      has: dialog.getByRole("heading", { name: "학급 관리" }),
    });
    await management.getByLabel("학급 이름", { exact: true }).fill(renamed);
    const renameRequest = teacher.waitForResponse(
      (response) =>
        response.url().endsWith("/api/classroom/classroom-rename") &&
        response.request().method() === "POST",
    );
    await management.getByRole("button", { name: "이름 변경" }).tap();
    const renameResponse = await renameRequest;
    expect(renameResponse.status()).toBe(200);
    expect(await renameResponse.json()).toEqual({ className: renamed });
    const renamedClass = await post<{ className: string }>(teacher, "find", {
      className: renamed,
    });
    expect(renamedClass.body.className).toBe(renamed);
    const afterRename = await post<StudentList>(teacher, "progress-read", {
      token: teacherSession.token,
    });
    expect(afterRename.body.students.map(({ id }) => id).sort()).toEqual(
      memberIds,
    );
    const deniedRename = await post(teacher, "classroom-rename", {
      token: studentSession.token,
      className: `무단${suffix.slice(-4)}`,
    });
    expect(deniedRename.response.status()).toBe(403);
    const foreignDelete = await post(teacher, "work-delete", {
      token: teacherSession.token,
      workId: foreignWork.body.workId,
    });
    expect(foreignDelete.response.status()).toBe(404);
    const foreignKick = await post(teacher, "student-kick", {
      token: teacherSession.token,
      memberId: foreignStudent.body.id,
    });
    expect(foreignKick.response.status()).toBe(404);

    const deleteButton = management.getByRole("button", {
      name: /삭제할 작품.*작품 삭제/,
    });
    teacher.once("dialog", (confirmation) => confirmation.accept());
    const deleteRequest = teacher.waitForResponse(
      (response) =>
        response.url().endsWith("/api/classroom/work-delete") &&
        response.request().method() === "POST",
    );
    await deleteButton.tap();
    const deleteResponse = await deleteRequest;
    expect(deleteResponse.status()).toBe(200);
    expect(await deleteResponse.json()).toEqual({ deleted: true });
    const remainingWorks = await post<WorkList>(teacher, "work-list", {
      token: teacherSession.token,
    });
    expect(remainingWorks.body.works.map(({ workId }) => workId)).toEqual([
      keptWork.body.workId,
    ]);
    const foreignWorks = await post<WorkList>(teacher, "work-list", {
      token: foreignTeacher.body.token,
    });
    expect(foreignWorks.body.works.map(({ workId }) => workId)).toContain(
      foreignWork.body.workId,
    );

    const closeEvent = student.evaluate(
      () =>
        new Promise<{ reason: string }>((resolve) => {
          window.addEventListener(
            "boxcraft-socket-close",
            (event) => resolve((event as CustomEvent).detail),
            { once: true },
          );
        }),
    );
    const kickButton = management.getByRole("button", {
      name: new RegExp(`${liveStudent}.*강퇴`),
    });
    teacher.once("dialog", (confirmation) => confirmation.accept());
    const kickRequest = teacher.waitForResponse(
      (response) =>
        response.url().endsWith("/api/classroom/student-kick") &&
        response.request().method() === "POST",
    );
    await kickButton.tap();
    const kickResponse = await kickRequest;
    expect(kickResponse.status()).toBe(200);
    expect(await kickResponse.json()).toEqual({ kicked: true });
    const closure = await closeEvent;
    expect(closure.reason.toLowerCase()).toContain("forbidden");
    const revokedPresence = await post(student, "presence", {
      token: studentSession.token,
      ...pose,
    });
    expect([401, 403]).toContain(revokedPresence.response.status());
    const survivingPresence = await post(teacher, "presence", {
      token: foreignStudent.body.token,
      ...pose,
    });
    expect(survivingPresence.response.ok()).toBeTruthy();
    await context.close();
  });
});
