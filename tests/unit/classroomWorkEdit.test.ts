import { expect, test } from "vitest";
import type { ClassroomWorkRegistration } from "../../src/classroom/classroomWorkContract";
import { createClassroomDirectory } from "../../src/classroom/server/classroomDirectory";
import { joinAfterClearingWorkshops } from "../fixtures/allWorkshopsCompleted";

test("updates only an owned work and keeps the owner's other saved work", () => {
  const directory = createClassroomDirectory(":memory:");
  try {
    const room = { className: "같은 반", avatarId: "hero" };
    const teacher = directory.create({ ...room, name: "선생님" });
    const otherTeacher = directory.create({
      ...room,
      className: "다른 반",
      name: "다른 교사",
    });
    const author = joinAfterClearingWorkshops(directory, {
      ...room,
      name: "작성자",
    });
    const visitor = joinAfterClearingWorkshops(directory, {
      ...room,
      name: "감상자",
    });
    const dims = { width: 1, height: 1, depth: 1 };
    const request: ClassroomWorkRegistration = {
      title: "첫 작품",
      parts: [{ id: "a", dimensions: dims }],
      placements: [
        {
          id: "placed",
          partId: "a",
          position: { x: 4, y: 0, z: 4 },
          rotation: 0,
        },
      ],
    };
    const first = directory.registerClassroomWork({
      ...request,
      token: author.token,
    });
    const second = directory.registerClassroomWork({
      ...request,
      title: "두번째",
      token: author.token,
    });
    const updated = {
      ...request,
      workId: first.workId,
      title: "수정한 작품",
      placements: [
        {
          ...request.placements[0],
          size: { ...dims, height: 3 },
          faces: {
            top: {
              color: "#2233aa",
              strokes: [{ color: "#ff9900", points: [{ x: 0.5, y: 0.25 }] }],
            },
          },
        },
      ],
    };
    expect(() =>
      directory.updateClassroomWork({ ...updated, token: visitor.token }),
    ).toThrow(expect.objectContaining({ status: 401 }));
    expect(
      directory.updateClassroomWork({ ...updated, token: author.token }),
    ).toMatchObject({
      workId: first.workId,
      title: updated.title,
      placements: updated.placements,
    });
    expect(
      directory.getClassroomWork({ token: visitor.token, workId: first.workId })
        .canEdit,
    ).toBeUndefined();
    expect(
      directory.getClassroomWork({ token: author.token, workId: first.workId })
        .canEdit,
    ).toBe(true);
    expect(
      directory
        .listClassroomWorks({ token: author.token })
        .works.map(({ workId }) => workId),
    ).toEqual([first.workId, second.workId]);
    expect(() =>
      directory.updateClassroomWork({
        ...updated,
        token: author.token,
        placements: [
          { ...updated.placements[0], position: { x: 4, y: -1, z: 4 } },
        ],
      }),
    ).toThrow(expect.objectContaining({ status: 400 }));
    const target = { workId: first.workId };
    for (const token of [visitor.token, otherTeacher.token]) {
      expect(() => directory.deleteClassroomWork({ token, ...target })).toThrow(
        expect.objectContaining({ status: 404 }),
      );
    }
    expect(
      directory.deleteClassroomWork({ token: author.token, ...target }),
    ).toEqual({ deleted: true });
    expect(
      directory
        .listClassroomWorks({ token: teacher.token })
        .works.map(({ workId }) => workId),
    ).toEqual([second.workId]);
    expect(
      directory.deleteClassroomWork({
        token: teacher.token,
        workId: second.workId,
      }),
    ).toEqual({ deleted: true });
    expect(directory.listClassroomWorks({ token: author.token }).works).toEqual(
      [],
    );
  } finally {
    directory.close();
  }
});
