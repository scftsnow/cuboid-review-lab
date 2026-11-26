import { randomUUID } from "node:crypto";
import { getAvatar } from "../avatarChoices";
import {
  CLASSROOM_LIFETIME_MS,
  CLASSROOM_NAME_LIMIT,
  classroomNameLength,
  type ClassroomPeer,
  type ClassroomRole,
  type ClassroomSession,
  type PlayerPose,
  type Profile,
} from "../classroomContract";
import {
  parseWorkshopProgress,
  type ClassroomProgressResponse,
} from "../classroomProgressContract";
import {
  openClassroomStore,
  type ClassroomMember,
  type ClassroomRoom,
} from "./classroomStore";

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

function profileOf(form: Form): Profile {
  const name = readName(form.name, "사용자 이름");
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

export function createClassroomDirectory(path: string, now = Date.now) {
  const store = openClassroomStore(path);
  const presence = new Map<string, { pose: PlayerPose; lastSeen: number }>();
  store.expire(now());

  function find(name: unknown, time: number) {
    const room = store.findRoom(nameKey(readName(name, "학급 이름")), time);
    if (!room)
      throw new ClassroomError(404, "그 이름의 학급을 찾을 수 없어요.");
    return room;
  }

  function list(name: unknown) {
    return { className: find(name, now()).name };
  }

  function findMember(
    room: ClassroomRoom,
    token: unknown,
    role: ClassroomRole,
    time: number,
  ) {
    if (typeof token !== "string") return undefined;
    const member = store.findToken(token, time);
    return member?.role === role && member.roomKey === room.key
      ? { ...member, token }
      : undefined;
  }

  function enter(
    room: ClassroomRoom,
    role: ClassroomRole,
    profile: Profile,
    previous?: ClassroomMember & { token: string },
  ) {
    const key = nameKey(profile.name);
    const sameName = store.findName(room.key, key);
    if (sameName && sameName.id !== previous?.id) {
      throw new ClassroomError(
        409,
        "이 학급에 같은 이름을 쓰는 사람이 있어요.",
      );
    }
    const unchanged =
      previous?.name === profile.name && previous.avatarId === profile.avatarId;
    const session: ClassroomSession = {
      id: unchanged ? previous.id : randomUUID(),
      token: unchanged ? previous.token : randomUUID(),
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
      const time = now();
      store.expire(time);
      const existing = store.findRoom(key, time);
      if (existing) {
        const previous = findMember(existing, form.token, "teacher", time);
        if (!previous)
          throw new ClassroomError(409, "같은 이름의 학급이 이미 열려 있어요.");
        return enter(existing, "teacher", profile, previous);
      }
      const room = { key, name, expiresAt: time + CLASSROOM_LIFETIME_MS };
      store.createRoom(room);
      return enter(room, "teacher", profile);
    });
  }

  function join(form: Form) {
    return store.transact(() => {
      const time = now();
      const room = find(form.className, time);
      const previous = findMember(room, form.token, "student", time);
      return enter(room, "student", profileOf(form), previous);
    });
  }

  function present(form: Form) {
    const token = typeof form.token === "string" ? form.token : "";
    const time = now();
    const member = store.findToken(token, time);
    if (!member) throw new ClassroomError(401, "학급에 다시 접속해 주세요.");
    presence.set(member.id, { pose: poseOf(form), lastSeen: time });
    const cutoff = time - PRESENT_FOR_MS;
    for (const [id, state] of presence)
      if (state.lastSeen < cutoff) presence.delete(id);
    const peers: ClassroomPeer[] = [];
    for (const peer of store.members(member.roomKey)) {
      const state = presence.get(peer.id);
      if (peer.id === member.id || !state) continue;
      peers.push({
        id: peer.id,
        name: peer.name,
        avatarId: peer.avatarId,
        ...state.pose,
      });
    }
    return { peers };
  }

  function activeMember(form: Form) {
    const token = typeof form.token === "string" ? form.token : "";
    const member = store.findToken(token, now());
    if (!member) throw new ClassroomError(401, "학급에 다시 접속해 주세요.");
    return member;
  }

  function updateProgress(form: Form) {
    const member = activeMember(form);
    if (member.role !== "student")
      throw new ClassroomError(403, "학생만 진행도를 기록할 수 있어요.");
    const workshops = parseWorkshopProgress(form);
    if (workshops === null)
      throw new ClassroomError(400, "학습 진행도를 확인할 수 없어요.");
    store.progress.write(member.id, workshops);
    return { updated: true };
  }

  function readProgress(form: Form): ClassroomProgressResponse {
    const member = activeMember(form);
    if (member.role !== "teacher")
      throw new ClassroomError(403, "교사만 진행도를 볼 수 있어요.");
    const students = [...store.members(member.roomKey)]
      .filter((peer) => peer.role === "student")
      .sort((a, b) => a.spawnIndex - b.spawnIndex || a.id.localeCompare(b.id))
      .map((peer) => ({
        id: peer.id,
        name: peer.name,
        workshops: parseWorkshopProgress(store.progress.read(peer.id)) ?? [],
      }));
    return { students };
  }

  return {
    list,
    create,
    join,
    present,
    updateProgress,
    readProgress,
    close: store.close,
  };
}
