import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { CLASSROOM_LIFETIME_MS } from "../../src/classroom/classroomContract";
import { createClassroomDirectory } from "../../src/classroom/server/classroomDirectory";

const teacher = { className: "ClassA", name: "모래", avatarId: "robot" };
const student = { className: "ClassA", name: "별빛", avatarId: "hero" };
const pose = { area: "village", x: 1, z: 2, yaw: 0 };

it("keeps a classroom and its members across reopening, and expires it exactly 14 days after creation", () => {
  const folder = mkdtempSync(join(tmpdir(), "boxcraft-test-"));
  const path = join(folder, "classrooms.sqlite");
  const start = Date.UTC(2026, 10, 26);
  expect(CLASSROOM_LIFETIME_MS).toBe(14 * 24 * 60 * 60 * 1000);
  let time = start;
  let directory = createClassroomDirectory(path, () => time);
  try {
    const owner = directory.create(teacher);
    const member = directory.join(student);
    directory.close();
    time = start + CLASSROOM_LIFETIME_MS - 1;
    directory = createClassroomDirectory(path, () => time);
    expect(directory.list("classa")).toEqual({ className: "ClassA" });
    expect(directory.create({ ...teacher, token: owner.token })).toEqual(owner);
    expect(directory.join({ ...student, token: member.token })).toEqual(member);
    expect(() => directory.join(student)).toThrow("같은 이름");
    directory.present({ ...pose, token: member.token });
    expect(directory.present({ ...pose, token: owner.token }).peers).toEqual([
      { id: member.id, ...member.profile, ...pose },
    ]);
    directory.close();
    time++;
    directory = createClassroomDirectory(path, () => time);
    expect(() => directory.list(teacher.className)).toThrow("찾을 수 없어요");
    expect(() => directory.present({ ...pose, token: owner.token })).toThrow(
      "다시 접속",
    );
    const replacement = directory.create(teacher);
    expect(replacement.id).not.toBe(owner.id);
    expect(directory.join(student).id).not.toBe(member.id);
  } finally {
    directory.close();
    unlinkSync(path);
    rmdirSync(folder);
  }
});

it("rejects equivalent room names and equivalent member names within the same room", () => {
  const directory = createClassroomDirectory(":memory:");
  try {
    const owner = directory.create({ ...teacher, name: "Leader" });
    expect(() =>
      directory.create({ ...teacher, className: " ｃｌａｓｓａ " }),
    ).toThrow("이미 열려");
    expect(() => directory.join({ ...student, name: " leader " })).toThrow(
      "같은 이름",
    );
    const member = directory.join(student);
    expect(() =>
      directory.create({ ...teacher, name: student.name, token: owner.token }),
    ).toThrow("같은 이름");
    expect(
      directory.join({ ...student, token: member.token, avatarId: "robot" })
        .profile.name,
    ).toBe(student.name);
    directory.create({ ...teacher, className: "다른학급" });
    expect(
      directory.join({ ...student, className: "다른학급" }).profile.name,
    ).toBe(student.name);
  } finally {
    directory.close();
  }
});

it("allows eight visible characters and rejects nine in either name", () => {
  const directory = createClassroomDirectory(":memory:");
  try {
    const eight = "가나다라마바사아";
    const nine = `${eight}자`;
    const paddedEight = `  ${eight}  `;
    const paddedNine = ` ${nine} `;
    const className = directory.create({
      ...teacher,
      className: paddedEight,
    }).className;
    expect(className).toBe(eight);
    expect(
      directory.join({ ...student, className, name: paddedEight }).profile.name,
    ).toBe(eight);
    expect(() => directory.create({ ...teacher, className: nine })).toThrow(
      "1~8자",
    );
    expect(() =>
      directory.join({ ...student, className, name: paddedNine }),
    ).toThrow("1~8자");
  } finally {
    directory.close();
  }
});
