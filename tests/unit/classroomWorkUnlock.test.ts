import { expect, it } from "vitest";
import { allWorkshopsCompleted } from "../fixtures/allWorkshopsCompleted";
import { WORKSHOPS_REQUIRED_FOR_WORK } from "../../src/classroom/classroomProgressContract";
import { createClassroomDirectory } from "../../src/classroom/server/classroomDirectory";

it("requires all five workshops before registration and keeps completed work visible", () => {
  const directory = createClassroomDirectory(":memory:");
  try {
    directory.create({ className: "교실", name: "교사", avatarId: "hero" });
    const { token } = directory.join({
      className: "교실",
      name: "학생",
      avatarId: "robot",
    });
    const form = {
      token,
      title: "첫 작품",
      parts: [{ id: "box", dimensions: { width: 1, height: 1, depth: 1 } }],
      placements: [
        {
          id: "one",
          partId: "box",
          position: { x: 0, y: 0, z: 0 },
          rotation: 0,
        },
      ],
    };
    const full = allWorkshopsCompleted();
    const four = full.map((row, index) =>
      index === 4 ? { ...row, confirmedQuizIds: [] } : row,
    );
    expect(() => directory.registerClassroomWork(form)).toThrow(
      WORKSHOPS_REQUIRED_FOR_WORK,
    );
    directory.updateProgress({ token, workshops: four });
    expect(() => directory.registerClassroomWork(form)).toThrow(
      WORKSHOPS_REQUIRED_FOR_WORK,
    );
    directory.updateProgress({ token, workshops: full });
    directory.updateProgress({ token, workshops: four });
    expect(directory.registerClassroomWork(form)).toMatchObject({
      title: "첫 작품",
    });
    const viewer = directory.join({
      className: "교실",
      name: "친구",
      avatarId: "hero",
    });
    expect(
      directory.listClassroomWorks({ token: viewer.token }).works,
    ).toHaveLength(1);
  } finally {
    directory.close();
  }
});
