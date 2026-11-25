import { randomUUID } from "node:crypto";
import { getAvatar } from "../avatarChoices";
import {
  CLASS_NAME_LIMIT,
  PLAYER_NAME_LIMIT,
  type ClassroomPeer,
  type ClassroomRole,
  type ClassroomSession,
  type PlayerPose,
  type Profile,
} from "../classroomContract";

type Member = {
  session: ClassroomSession;
  pose?: PlayerPose;
  lastSeen: number;
};
type Room = { name: string; members: Map<string, Member> };
type Form = Record<string, unknown>;
const PRESENT_FOR_MS = 8000;

export class ClassroomError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function text(value: unknown, limit: number, message: string) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (clean.length < 1 || clean.length > limit)
    throw new ClassroomError(400, message);
  return clean;
}

function className(value: unknown) {
  return text(value, CLASS_NAME_LIMIT, "학급 이름을 확인해 주세요.");
}

function profileOf(form: Form): Profile {
  const name = text(
    form.name,
    PLAYER_NAME_LIMIT,
    "마을에서 사용할 이름을 확인해 주세요.",
  );
  const avatar = getAvatar(form.avatarId);
  if (!avatar) throw new ClassroomError(400, "캐릭터를 골라 주세요.");
  return { name, avatarId: avatar.id };
}

function coordinate(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 100
  );
}

function poseOf(form: Form): PlayerPose {
  const { area, x, z, yaw } = form;
  if (
    (area !== "village" && area !== "workshop") ||
    !coordinate(x) ||
    !coordinate(z) ||
    !coordinate(yaw)
  ) {
    throw new ClassroomError(400, "캐릭터 위치를 확인할 수 없어요.");
  }
  return { area, x, z, yaw };
}

export function createClassroomDirectory() {
  const rooms = new Map<string, Room>();
  const memberRooms = new Map<string, Room>();
  const key = (name: string) => name.normalize("NFKC").toLocaleLowerCase("ko");

  function find(name: unknown) {
    const room = rooms.get(key(className(name)));
    if (!room)
      throw new ClassroomError(404, "그 이름의 학급을 찾을 수 없어요.");
    return room;
  }

  function list(name: unknown) {
    return { className: find(name).name };
  }

  function findMember(room: Room, token: unknown, role: ClassroomRole) {
    if (typeof token !== "string") return undefined;
    const member = room.members.get(token)?.session;
    return member?.role === role ? member : undefined;
  }

  function enter(
    room: Room,
    role: ClassroomRole,
    profile: Profile,
    previous?: ClassroomSession,
  ) {
    if (
      previous?.profile.name === profile.name &&
      previous.profile.avatarId === profile.avatarId
    ) {
      return previous;
    }
    const session: ClassroomSession = {
      id: randomUUID(),
      token: randomUUID(),
      className: room.name,
      spawnIndex: previous?.spawnIndex ?? room.members.size,
      role,
      profile,
    };
    if (previous) {
      room.members.delete(previous.token);
      memberRooms.delete(previous.token);
    }
    room.members.set(session.token, { session, lastSeen: Date.now() });
    memberRooms.set(session.token, room);
    return session;
  }

  function create(form: Form) {
    const name = className(form.className);
    const roomKey = key(name);
    const profile = profileOf(form);
    const existing = rooms.get(roomKey);
    if (existing) {
      const previous = findMember(existing, form.token, "teacher");
      if (!previous)
        throw new ClassroomError(409, "같은 이름의 학급이 이미 열려 있어요.");
      return enter(existing, "teacher", profile, previous);
    }
    const room = { name, members: new Map<string, Member>() };
    rooms.set(roomKey, room);
    return enter(room, "teacher", profile);
  }

  function join(form: Form) {
    const room = find(form.className);
    const previous = findMember(room, form.token, "student");
    return enter(room, "student", profileOf(form), previous);
  }

  function present(form: Form) {
    const token = typeof form.token === "string" ? form.token : "";
    const room = memberRooms.get(token);
    const member = room?.members.get(token);
    if (!room || !member)
      throw new ClassroomError(401, "학급에 다시 접속해 주세요.");
    member.pose = poseOf(form);
    const cutoff = Date.now() - PRESENT_FOR_MS;
    member.lastSeen = Date.now();
    const peers: ClassroomPeer[] = [];
    for (const peer of room.members.values()) {
      if (peer === member || peer.lastSeen < cutoff || !peer.pose) continue;
      peers.push({
        id: peer.session.id,
        ...peer.session.profile,
        ...peer.pose,
      });
    }
    return { peers };
  }

  return { list, create, join, present };
}
