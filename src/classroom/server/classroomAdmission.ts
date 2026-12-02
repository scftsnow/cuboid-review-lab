import { createHash, randomUUID } from "node:crypto";
import { getAvatar } from "../avatarChoices";
import {
  CLASSROOM_NAME_LIMIT,
  classroomNameLength,
  type ClassroomRole,
  type ClassroomSession,
  type Profile,
} from "../classroomContract";
import { ClassroomError } from "./classroomErrors";
import {
  openClassroomStore,
  type ClassroomMember,
  type ClassroomRoom,
} from "./classroomStore";

type Form = Record<string, unknown>;
type ClassroomStore = ReturnType<typeof openClassroomStore>;

function readName(value: unknown, label: string) {
  const clean = typeof value === "string" ? value.trim().normalize("NFC") : "";
  if (!clean || classroomNameLength(clean) > CLASSROOM_NAME_LIMIT)
    throw new ClassroomError(
      400,
      `${label}은 1~${CLASSROOM_NAME_LIMIT}자로 입력해 주세요.`,
    );
  return clean;
}

function nameKey(name: string) {
  return name.normalize("NFKC").toLocaleLowerCase("ko");
}

function classroomId(room: ClassroomRoom) {
  return createHash("sha256")
    .update(JSON.stringify([room.key, room.generation]), "utf8")
    .digest("base64url");
}

function findRoomByNameKey(store: ClassroomStore, key: string) {
  return (
    store.connection
      .prepare("SELECT key, name, generation FROM rooms")
      .all() as ClassroomRoom[]
  ).find((room) => nameKey(room.name) === key);
}

function profileOf(form: Form): Profile {
  const name = readName(form.name, "사용자 이름");
  const avatar = getAvatar(form.avatarId);
  if (!avatar) throw new ClassroomError(400, "캐릭터를 골라 주세요.");
  return { name, avatarId: avatar.id };
}

function readToken(value: unknown) {
  if (typeof value !== "string" || value.length === 0)
    throw new ClassroomError(401, "학급에 다시 접속해 주세요.");
  return value;
}

export function createClassroomAdmission(
  source: string | ClassroomStore,
  now = Date.now,
) {
  const store =
    typeof source === "string" ? openClassroomStore(source) : source;

  function readActiveRoom(roomKey: string, expectedId: string) {
    const room = store.findRoom(roomKey);
    if (!room || classroomId(room) !== expectedId) return undefined;
    return {
      roomKey: room.key,
      classroomId: classroomId(room),
      className: room.name,
    };
  }

  function readActiveRoomForTeacher(tokenValue: unknown) {
    if (typeof tokenValue !== "string" || tokenValue.length === 0)
      return undefined;
    const member = store.findToken(tokenValue);
    if (member?.role !== "teacher") return undefined;
    const room = store.findRoom(member.roomKey);
    if (!room) return undefined;
    return {
      roomKey: room.key,
      classroomId: classroomId(room),
      className: room.name,
    };
  }

  function find(nameValue: unknown) {
    const name = readName(nameValue, "학급 이름");
    const room = findRoomByNameKey(store, nameKey(name));
    if (!room)
      throw new ClassroomError(404, "그 이름의 학급을 찾을 수 없어요.");
    return {
      className: room.name,
      roomKey: room.key,
      classroomId: classroomId(room),
    };
  }

  function enter(
    room: ClassroomRoom,
    role: ClassroomRole,
    profile: Profile,
    previous?: ClassroomMember,
    previousToken?: string,
  ): ClassroomSession {
    const key = nameKey(profile.name);
    const sameName = store.findName(room.key, key);
    if (sameName && sameName.id !== previous?.id)
      throw new ClassroomError(
        409,
        "이 학급에 같은 이름을 쓰는 사람이 있어요.",
      );
    const unchanged =
      previous?.name === profile.name && previous.avatarId === profile.avatarId;
    const session: ClassroomSession = {
      id: unchanged && previous ? previous.id : randomUUID(),
      token: unchanged && previousToken ? previousToken : randomUUID(),
      className: room.name,
      spawnIndex: previous?.spawnIndex ?? store.memberCount(room.key),
      role,
      profile,
    };
    if (!unchanged) {
      if (previous) store.removeMember(previous.id);
      store.insertMember(room.key, key, session);
    }
    return session;
  }

  function create(form: Form) {
    const name = readName(form.className, "학급 이름");
    const key = nameKey(name);
    const profile = profileOf(form);
    return store.transact(() => {
      const existing = findRoomByNameKey(store, key);
      if (existing) {
        const token = typeof form.token === "string" ? form.token : "";
        const member = store.findToken(token);
        const previous =
          member?.role === "teacher" && member.roomKey === existing.key
            ? member
            : undefined;
        if (!previous)
          throw new ClassroomError(409, "같은 이름의 학급이 이미 열려 있어요.");
        return enter(existing, "teacher", profile, previous, token);
      }
      const room: ClassroomRoom = {
        key: store.findRoom(key) ? `${key}:${randomUUID()}` : key,
        name,
        generation: Math.trunc(now()),
      };
      store.createRoom(room);
      return enter(room, "teacher", profile);
    });
  }

  function renameRoom(roomKey: string, value: unknown) {
    const name = readName(value, "학급 이름");
    return store.transact(() => {
      const room =
        typeof roomKey === "string" ? store.findRoom(roomKey) : undefined;
      if (!room)
        throw new ClassroomError(404, "그 이름의 학급을 찾을 수 없어요.");
      const existing = findRoomByNameKey(store, nameKey(name));
      if (existing && existing.key !== room.key)
        throw new ClassroomError(409, "같은 이름의 학급이 이미 열려 있어요.");
      store.connection
        .prepare("UPDATE rooms SET name = ? WHERE key = ?")
        .run(name, room.key);
      return { className: name };
    });
  }

  function join(form: Form) {
    const roomKey = typeof form.roomKey === "string" ? form.roomKey : "";
    if (!roomKey)
      throw new ClassroomError(404, "그 이름의 학급을 찾을 수 없어요.");
    const profile = profileOf(form);
    return store.transact(() => {
      const room = store.findRoom(roomKey);
      if (!room)
        throw new ClassroomError(404, "그 이름의 학급을 찾을 수 없어요.");
      const token = typeof form.token === "string" ? form.token : "";
      const member = store.findToken(token);
      const previous =
        member?.role === "student" && member.roomKey === room.key
          ? member
          : undefined;
      return enter(room, "student", profile, previous, token);
    });
  }

  function resume(
    roomKey: string,
    expectedId: string,
    tokenValue: unknown,
    memberId: string,
  ): ClassroomSession {
    const token = readToken(tokenValue);
    const room = store.findRoom(roomKey);
    const member = store.findToken(token);
    if (
      !room ||
      classroomId(room) !== expectedId ||
      !member ||
      member.role !== "student" ||
      member.roomKey !== room.key ||
      member.id !== memberId
    )
      throw new ClassroomError(401, "학급에 다시 접속해 주세요.");
    return {
      id: member.id,
      token,
      className: room.name,
      spawnIndex: member.spawnIndex,
      role: "student",
      profile: { name: member.name, avatarId: member.avatarId },
    };
  }

  return {
    find,
    create,
    join,
    renameRoom,
    resume,
    readActiveRoom,
    readActiveRoomForTeacher,
    close: store.close,
  };
}
