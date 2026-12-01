import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { WorkshopProgress } from "../../src/classroom/classroomProgressContract";
import { createClassroomDirectory } from "../../src/classroom/server/classroomDirectory";
import { TOPICS, TOPIC_ORDER, requiredQuizIds } from "../../src/lesson/topics";

const teacher = { className: "ClassA", name: "모래", avatarId: "robot" };
const student = { className: "ClassA", name: "별빛", avatarId: "hero" };

function temporaryDatabase() {
  const folder = mkdtempSync(join(tmpdir(), "boxcraft-progress-test-"));
  return { folder, path: join(folder, "classrooms.sqlite") };
}

function removeDatabase(path: string, folder: string) {
  unlinkSync(path);
  rmdirSync(folder);
}

function changedProgress(): WorkshopProgress[] {
  const activeTopic = TOPIC_ORDER[0];
  return TOPIC_ORDER.map((topicId) => ({
    topicId,
    stepId:
      topicId === activeTopic ? (TOPICS[topicId].stepIds[0] ?? null) : null,
    confirmedQuizIds:
      topicId === activeTopic ? requiredQuizIds(topicId).slice(0, 1) : [],
  }));
}

it("projects current progress only to a teacher of the same classroom", () => {
  const { folder, path } = temporaryDatabase();
  const directory = createClassroomDirectory(path);
  try {
    const owner = directory.create(teacher);
    const member = directory.join(student);
    expect(directory.readProgress({ token: owner.token })).toEqual({
      students: [{ id: member.id, name: student.name, workshops: [] }],
    });

    const workshops = changedProgress();
    expect(
      directory.updateProgress({ token: member.token, workshops }),
    ).toEqual({ updated: true });
    expect(directory.readProgress({ token: owner.token })).toEqual({
      students: [{ id: member.id, name: student.name, workshops }],
    });
    expect(() =>
      directory.updateProgress({
        token: member.token,
        workshops: [{ topicId: "unknown" }],
      }),
    ).toThrow("학습 진행도");

    const otherTeacher = directory.create({
      ...teacher,
      className: "ClassB",
      name: "구름",
    });
    expect(directory.readProgress({ token: otherTeacher.token })).toEqual({
      students: [],
    });
    expect(() => directory.readProgress({ token: member.token })).toThrow(
      "교사만",
    );
    expect(() =>
      directory.updateProgress({ token: owner.token, workshops }),
    ).toThrow("학생만");
  } finally {
    directory.close();
    removeDatabase(path, folder);
  }
});

it("removes projected progress with the replaced member", () => {
  const { folder, path } = temporaryDatabase();
  const directory = createClassroomDirectory(path);
  try {
    const owner = directory.create(teacher);
    const member = directory.join(student);
    const workshops = changedProgress();
    directory.updateProgress({ token: member.token, workshops });
    expect(
      directory.readProgress({ token: owner.token }).students[0].workshops,
    ).toEqual(workshops);

    const replaced = directory.join({
      ...student,
      token: member.token,
      avatarId: "robot",
    });
    expect(replaced.id).not.toBe(member.id);
    expect(directory.readProgress({ token: owner.token })).toEqual({
      students: [{ id: replaced.id, name: student.name, workshops: [] }],
    });
  } finally {
    directory.close();
    removeDatabase(path, folder);
  }
});

it("keeps the same classroom progress after the former retention window", () => {
  const { folder, path } = temporaryDatabase();
  const start = Date.UTC(2026, 10, 26);
  let time = start;
  let directory = createClassroomDirectory(path, () => time);
  try {
    const owner = directory.create(teacher);
    const member = directory.join(student);
    const workshops = changedProgress();
    directory.updateProgress({ token: member.token, workshops });

    directory.close();
    time = start + 30 * 24 * 60 * 60 * 1000;
    directory = createClassroomDirectory(path, () => time);
    expect(directory.readProgress({ token: owner.token })).toEqual({
      students: [{ id: member.id, name: student.name, workshops }],
    });
    expect(
      directory.readProgress({
        token: directory.create({ ...teacher, className: "ClassB" }).token,
      }),
    ).toEqual({ students: [] });
    expect(() => directory.readProgress({ token: "invalid-token" })).toThrow(
      "다시 접속",
    );
  } finally {
    directory.close();
    removeDatabase(path, folder);
  }
});
