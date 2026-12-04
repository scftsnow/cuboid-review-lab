import { joinAfterClearingWorkshops } from "../fixtures/allWorkshopsCompleted";
import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  CLASSROOM_WORK_BODY_LIMIT,
  type ClassroomWorkRegistration,
} from "../../src/classroom/classroomWorkContract";
import {
  ClassroomError,
  createClassroomDirectory,
} from "../../src/classroom/server/classroomDirectory";
const start = Date.UTC(2026, 10, 26);
const profile = (className: string, name: string, avatarId: string) => ({
  className,
  name,
  avatarId,
});
const teacherA = profile("ClassA", "모래", "robot");
const studentA = profile("ClassA", "별빛", "hero");
const teacherB = profile("ClassB", "바람", "robot");
const studentB = profile("ClassB", "구름", "hero");
const placement = (id: string, x: number, rotation: 0 | 1, partId: string) => ({
  id,
  partId,
  position: { x, y: 0, z: 0 },
  rotation,
});
function makeWork(
  title: string,
  points = 2,
  duplicatePlacement = false,
): ClassroomWorkRegistration {
  return {
    title,
    parts: [
      {
        id: "part-a",
        dimensions: { width: 2, height: 1, depth: 1 },
        faces: {
          top: {
            color: "#ffcc00",
            strokes: [
              {
                color: "#123456",
                width: 0.08,
                points: Array.from({ length: points }, (_, index) => ({
                  x: index % 2 === 0 ? 0.2 : 0.8,
                  y: index % 2 === 0 ? 0.3 : 0.7,
                })),
              },
            ],
          },
        },
      },
    ],
    placements: [
      placement("place-1", 0, 0, "part-a"),
      placement(duplicatePlacement ? "place-1" : "place-2", 2, 1, "part-a"),
    ],
  };
}
function summary(workId: string, title: string) {
  return { workId, title, authorName: "별빛" };
}
function setup() {
  const folder = mkdtempSync(join(tmpdir(), "boxcraft-works-"));
  const path = join(folder, "classrooms.sqlite");
  let time = start;
  const directory = createClassroomDirectory(path, () => time);
  return {
    directory,
    advanceTo(value: number) {
      time = value;
    },
    cleanup() {
      directory.close();
      unlinkSync(path);
      rmdirSync(folder);
    },
  };
}
function statusOf(action: () => unknown): number {
  try {
    action();
  } catch (error) {
    if (error instanceof ClassroomError) return error.status;
    throw error;
  }
  throw new Error("ClassroomError was expected");
}
it("registers a decorated work and lets the same classroom list and read it back", () => {
  const { directory, cleanup } = setup();
  try {
    const owner = directory.create(teacherA);
    const author = joinAfterClearingWorkshops(directory, studentA);
    expect(directory.listClassroomWorks({ token: author.token })).toEqual({
      works: [],
    });
    const registered = directory.registerClassroomWork({
      token: author.token,
      ...makeWork("분수대 작품"),
    });
    expect(registered.title).toBe("분수대 작품");
    expect(registered.authorName).toBe("별빛");
    expect(directory.listClassroomWorks({ token: owner.token })).toEqual({
      works: [summary(registered.workId, "분수대 작품")],
    });
    expect(
      directory.getClassroomWork({
        token: owner.token,
        workId: registered.workId,
      }),
    ).toEqual(registered);
  } finally {
    cleanup();
  }
});
it("keeps repeated part copies and rejects duplicate placement ids", () => {
  const { directory, cleanup } = setup();
  try {
    directory.create(teacherA);
    const { token } = joinAfterClearingWorkshops(directory, studentA);
    const request = makeWork("반복 배치 작품");
    const registered = directory.registerClassroomWork({ token, ...request });
    expect(registered.parts).toEqual(request.parts);
    expect(registered.placements).toEqual(request.placements);
    expect(
      directory.getClassroomWork({ token, workId: registered.workId }),
    ).toEqual({ ...registered, canEdit: true });
    const duplicate = makeWork("중복 배치", 2, true);
    expect(
      statusOf(() => directory.registerClassroomWork({ token, ...duplicate })),
    ).toBe(400);
  } finally {
    cleanup();
  }
});
it("rejects invalid tokens, blocks another classroom, and preserves works past expiry", () => {
  const { directory, advanceTo, cleanup } = setup();
  try {
    const owner = directory.create(teacherA);
    const author = joinAfterClearingWorkshops(directory, studentA);
    directory.create(teacherB);
    const visitor = directory.join(studentB);
    const registered = directory.registerClassroomWork({
      token: author.token,
      ...makeWork("우리 반 작품"),
    });
    const invalidWork = {
      token: "invalid-classroom-token",
      workId: registered.workId,
    };
    expect(
      statusOf(() =>
        directory.listClassroomWorks({ token: invalidWork.token }),
      ),
    ).toBe(401);
    expect(statusOf(() => directory.getClassroomWork(invalidWork))).toBe(401);
    expect(
      statusOf(() =>
        directory.getClassroomWork({
          token: visitor.token,
          workId: registered.workId,
        }),
      ),
    ).toBe(401);
    expect(directory.listClassroomWorks({ token: visitor.token })).toEqual({
      works: [],
    });
    const teacherWork = directory.registerClassroomWork({
      token: owner.token,
      ...makeWork("교사 작품"),
    });
    expect(teacherWork.authorName).toBe(teacherA.name);
    advanceTo(start + 15 * 24 * 60 * 60 * 1000);
    for (const token of [author.token, owner.token]) {
      const works = directory.listClassroomWorks({ token }).works;
      expect(works.map(({ workId }) => workId)).toEqual([
        registered.workId,
        teacherWork.workId,
      ]);
      expect(
        directory.getClassroomWork({ token, workId: registered.workId }),
      ).toMatchObject(registered);
    }
  } finally {
    cleanup();
  }
});
it("separates invalid, empty-id and oversized requests while preserving the work for retry", () => {
  const { directory, cleanup } = setup();
  try {
    directory.create(teacherA);
    const author = joinAfterClearingWorkshops(directory, studentA);
    const registered = directory.registerClassroomWork({
      token: author.token,
      ...makeWork("지켜질 작품"),
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(
        statusOf(() =>
          directory.registerClassroomWork({
            token: author.token,
            ...makeWork("배치 없음"),
            placements: [],
          }),
        ),
      ).toBe(400);
      expect(
        statusOf(() =>
          directory.getClassroomWork({ token: author.token, workId: "" }),
        ),
      ).toBe(400);
      const oversized = makeWork("큰 작품", 40000);
      expect(JSON.stringify(oversized).length).toBeGreaterThan(
        CLASSROOM_WORK_BODY_LIMIT,
      );
      expect(
        statusOf(() =>
          directory.registerClassroomWork({
            token: author.token,
            ...oversized,
          }),
        ),
      ).toBe(413);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
      const retry = directory.registerClassroomWork({
        token: author.token,
        ...makeWork("다시 등록한 작품"),
      });
      expect(retry.title).toBe("다시 등록한 작품");
      expect(
        directory.listClassroomWorks({ token: author.token }).works,
      ).toEqual([
        summary(registered.workId, "지켜질 작품"),
        summary(retry.workId, "다시 등록한 작품"),
      ]);
    } finally {
      errorSpy.mockRestore();
      logSpy.mockRestore();
    }
  } finally {
    cleanup();
  }
});
