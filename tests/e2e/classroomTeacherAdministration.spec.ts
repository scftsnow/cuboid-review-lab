import { allWorkshopsCompleted } from "../fixtures/allWorkshopsCompleted";
import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import WebSocket from "ws";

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
    teacher.setDefaultTimeout(10_000);
    const suffix = Date.now().toString(36);
    const className = `반${suffix.slice(-5)}`;
    const renamed = `별${suffix.slice(-5)}`;
    await teacher.goto("/teacher/");
    await teacher.getByRole("button", { name: "시작하기" }).tap();
    await teacher.getByLabel("학급 이름", { exact: true }).fill(className);
    await teacher.getByRole("button", { name: "다음", exact: true }).tap();
    await teacher.getByLabel("이름", { exact: true }).fill("담임 선생님");
    const selectTeacherAvatar = teacher.getByRole("button", {
      name: "선택",
      exact: true,
    });
    await expect(selectTeacherAvatar).toBeEnabled();
    const [teacherSessionResponse] = await Promise.all([
      teacher.waitForResponse(
        (response) =>
          response.url().endsWith("/api/classroom/create") &&
          response.request().method() === "POST",
      ),
      selectTeacherAvatar.tap(),
    ]);
    expect(teacherSessionResponse.ok()).toBeTruthy();
    const teacherSession = (await teacherSessionResponse.json()) as Session;
    const sameRoomStudent = await post<Session>(teacher, "join", {
      className,
      name: "남을 학생",
      avatarId: "hero",
    });
    expect(sameRoomStudent.response.ok()).toBeTruthy();
    // prettier-ignore
    expect((await post(teacher, "progress-update", { token: sameRoomStudent.body.token, workshops: allWorkshopsCompleted() })).response.ok()).toBeTruthy();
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
    // prettier-ignore
    expect((await post(teacher, "progress-update", { token: foreignStudent.body.token, workshops: allWorkshopsCompleted() })).response.ok()).toBeTruthy();
    const foreignWork = await post<WorkSummary>(teacher, "work-register", {
      token: foreignStudent.body.token,
      ...workSnapshot("다른 반 작품"),
    });
    expect(foreignTeacher.response.ok()).toBeTruthy();
    expect(foreignStudent.response.ok()).toBeTruthy();
    expect(foreignWork.response.ok()).toBeTruthy();
    const liveStudent = `강퇴 학생${suffix.slice(-3)}`;
    const liveSession = await post<Session>(teacher, "join", {
      className,
      name: liveStudent,
      avatarId: "hero",
    });
    expect(liveSession.response.ok()).toBeTruthy();
    const pose = { area: "village", x: 0, z: 0, yaw: 0 };
    const origin = new URL(teacher.url()).origin;
    const socket = new WebSocket(
      new URL("/api/classroom/presence", origin.replace(/^http/, "ws")),
      { origin },
    );
    await once(socket, "open");
    const ready = once(socket, "message");
    socket.send(
      JSON.stringify({ type: "auth", token: liveSession.body.token }),
    );
    const [readyMessage] = await ready;
    expect(JSON.parse(readyMessage.toString())).toEqual({
      type: "ready",
      memberId: liveSession.body.id,
    });
    try {
      const before = await post<StudentList>(teacher, "progress-read", {
        token: teacherSession.token,
      });
      expect(before.response.ok()).toBeTruthy();
      const memberIds = before.body.students.map(({ id }) => id).sort();
      expect(memberIds).toContain(sameRoomStudent.body.id);
      expect(memberIds).toContain(liveSession.body.id);

      const teacherProgress = teacher.getByRole("button", {
        name: "학생 진행도",
      });
      await teacherProgress.tap();
      const dialog = teacher.getByRole("dialog");
      await expect(
        dialog.getByRole("heading", { name: "학급 관리" }),
      ).toBeVisible();
      const management = dialog.getByRole("region", { name: "학급 관리" });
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
      const sameTeacher = await post<Session>(teacher, "create", {
        token: teacherSession.token,
        className: renamed,
        name: "담임 선생님",
        avatarId: "hero",
      });
      expect(sameTeacher.response.ok()).toBeTruthy();
      expect(sameTeacher.body.id).toBe(teacherSession.id);
      expect(sameTeacher.body.token).toBe(teacherSession.token);
      const afterRename = await post<StudentList>(teacher, "progress-read", {
        token: teacherSession.token,
      });
      expect(afterRename.body.students.map(({ id }) => id).sort()).toEqual(
        memberIds,
      );
      const deniedRename = await post(teacher, "classroom-rename", {
        token: liveSession.body.token,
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
        name: "작품 삭제 삭제할 작품",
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

      const kickButton = management.getByRole("button", {
        name: `강퇴 ${liveStudent}`,
      });
      const kickedMessage = once(socket, "message");
      const socketClosed = once(socket, "close");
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
      const [errorMessage] = await kickedMessage;
      expect(JSON.parse(errorMessage.toString())).toMatchObject({
        type: "error",
        code: "CLASSROOM_FORBIDDEN",
      });
      const [closeCode] = await socketClosed;
      expect(closeCode).toBe(1008);
      const revokedPresence = await post(teacher, "presence", {
        token: liveSession.body.token,
        ...pose,
      });
      expect([401, 403]).toContain(revokedPresence.response.status());
      const survivingPresence = await post(teacher, "presence", {
        token: sameRoomStudent.body.token,
        ...pose,
      });
      expect(survivingPresence.response.ok()).toBeTruthy();
    } finally {
      socket.close();
      await context.close();
    }
  });
});
