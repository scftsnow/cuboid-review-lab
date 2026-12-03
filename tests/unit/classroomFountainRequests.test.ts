import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getClassroomWork,
  listClassroomWorks,
} from "../../src/classroom/classroomClient";
import { deleteClassroomWork } from "../../src/classroom/classroomWorkDelete";
import { setActiveStudentConnection } from "../../src/classroom/classroomPresenceClient";

const expiredWorkRequests = [
  ["list", () => listClassroomWorks("student-token")],
  ["detail", () => getClassroomWork("student-token", "work-1")],
  ["delete", () => deleteClassroomWork("student-token", "work-1")],
] as const;

describe("expired student gallery requests", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T00:00:00.000Z"));
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    setActiveStudentConnection(null);
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(expiredWorkRequests)(
    "%s rejects with the expired-invite error without fetching",
    async (_name, request) => {
      const expiresAt = Date.now() + 1_000;
      setActiveStudentConnection({
        httpsOrigin: "https://classroom.example.test",
        wssUrl: "wss://classroom.example.test/api/classroom/presence",
        installationId: "installation-1",
        classroomId: "classroom-1",
        runId: "run-1",
        inviteCode: "invite-1",
        expiresAt,
      } as Parameters<typeof setActiveStudentConnection>[0]);

      await vi.advanceTimersByTimeAsync(1_001);

      await expect(request()).rejects.toThrow("CLASSROOM_INVITE_EXPIRED");
      expect(fetch).not.toHaveBeenCalled();
    },
  );
});
