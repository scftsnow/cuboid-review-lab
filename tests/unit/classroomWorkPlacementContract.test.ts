import { expect, it } from "vitest";
import {
  parseClassroomWorkDetailResponse,
  parseRegisterClassroomWorkRequest,
} from "../../src/classroom/classroomWorkContract";

it("rejects copying a box in a new work and keeps old exhibits readable", () => {
  const copied = {
    title: "작품",
    parts: [{ id: "box-a", dimensions: { width: 2, height: 2, depth: 2 } }],
    placements: [
      { id: "a", partId: "box-a", position: { x: 0, y: 0, z: 0 }, rotation: 0 },
      { id: "b", partId: "box-a", position: { x: 3, y: 0, z: 0 }, rotation: 0 },
    ],
  };
  expect(parseRegisterClassroomWorkRequest(copied)).toBeNull();
  expect(
    parseClassroomWorkDetailResponse({
      ...copied,
      workId: "old",
      authorName: "별빛",
    })?.placements,
  ).toEqual(copied.placements);
});
