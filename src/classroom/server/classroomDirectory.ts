import {
  CLASSROOM_NAME_LIMIT,
  classroomNameLength,
  type ClassroomPeer,
  type ClassroomRole,
  type PlayerPose,
} from "../classroomContract";
import {
  hasConfirmedAllWorkshops,
  isWorkshopConfirmed,
  parseWorkshopProgress,
  WORKSHOPS_REQUIRED_FOR_WORK,
  type ClassroomProgressResponse,
} from "../classroomProgressContract";
import { openClassroomStore } from "./classroomStore";
import { createClassroomAdmission } from "./classroomAdmission";
import {
  ClassroomWorkStoreError,
  createClassroomWorkStore,
} from "./classroomWorkStore";
type Form = Record<string, unknown>;
const PRESENT_FOR_MS = 8000;
type ClassroomStore = ReturnType<typeof openClassroomStore>;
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
function coordinate(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 100
  );
}
function poseOf(form: Form): PlayerPose {
  const { area, x, z, yaw } = form;
  const valid =
    (area === "village" || area === "workshop") &&
    coordinate(x) &&
    coordinate(z) &&
    coordinate(yaw);
  if (!valid) throw new ClassroomError(400, "캐릭터 위치를 확인할 수 없어요.");
  return { area, x, z, yaw };
}
export function createClassroomDirectory(
  source: string | ClassroomStore,
  now = Date.now,
) {
  const store =
    typeof source === "string" ? openClassroomStore(source) : source;
  const admission = createClassroomAdmission(store, now);
  const works = createClassroomWorkStore(store.connection, now);
  const presence = new Map<string, { pose: PlayerPose; lastSeen: number }>();
  const studentKickedListeners = new Set<(memberId: string) => void>();
  function find(name: unknown) {
    return admission.find(readName(name, "학급 이름"));
  }
  function authenticate(token: unknown, role?: ClassroomRole) {
    if (typeof token !== "string" || token.length === 0)
      throw new ClassroomError(400, "학급 인증을 확인할 수 없어요.");
    if (role !== undefined && role !== "student" && role !== "teacher")
      throw new ClassroomError(400, "학급 역할을 확인할 수 없어요.");
    const member = store.findToken(token);
    if (!member) throw new ClassroomError(401, "학급에 다시 접속해 주세요.");
    if (role !== undefined && member.role !== role)
      throw new ClassroomError(
        403,
        role === "student"
          ? "학생만 작품을 등록할 수 있어요."
          : "교사만 이 기능을 사용할 수 있어요.",
      );
    return { ...member };
  }
  function workResult<T>(work: () => T): T {
    try {
      return work();
    } catch (error) {
      if (!(error instanceof ClassroomWorkStoreError)) throw error;
      const status = error.status === 403 ? 401 : error.status;
      throw new ClassroomError(status, error.message);
    }
  }
  function create(form: Form) {
    return admission.create(form);
  }
  function join(form: Form) {
    const room = find(form.className);
    return admission.join({ ...form, roomKey: room.roomKey });
  }
  function present(form: Form, expectedRole?: ClassroomRole) {
    const time = now();
    const member = authenticate(form.token, expectedRole);
    presence.set(member.id, { pose: poseOf(form), lastSeen: time });
    const cutoff = time - PRESENT_FOR_MS;
    for (const [id, state] of presence)
      if (state.lastSeen < cutoff) presence.delete(id);
    const peers: ClassroomPeer[] = store
      .members(member.roomKey)
      .flatMap((peer) => {
        const state = presence.get(peer.id);
        if (peer.id === member.id || !state) return [];
        const { pose } = state;
        const { id, name, avatarId } = peer;
        return [{ id, name, avatarId, ...pose }];
      });
    return { peers };
  }
  function work<T>(form: Form, run: (form: Form) => T, role?: ClassroomRole) {
    authenticate(form.token, role);
    return workResult(() => run(form));
  }
  function updateProgress(form: Form) {
    const member = authenticate(form.token);
    if (member.role !== "student")
      throw new ClassroomError(403, "학생만 진행도를 기록할 수 있어요.");
    const workshops = parseWorkshopProgress(form);
    if (workshops === null)
      throw new ClassroomError(400, "학습 진행도를 확인할 수 없어요.");
    const previous =
      parseWorkshopProgress(store.progress.read(member.id)) ?? [];
    store.progress.write(
      member.id,
      workshops.map((row, index) => {
        const saved = previous[index];
        return saved && isWorkshopConfirmed(saved)
          ? { ...row, confirmedQuizIds: saved.confirmedQuizIds }
          : row;
      }),
    );
    return { updated: true };
  }
  function readProgress(form: Form): ClassroomProgressResponse {
    const member = authenticate(form.token);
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
  function renameClassroom(form: Form) {
    const teacher = authenticate(form.token, "teacher");
    return admission.renameRoom(teacher.roomKey, form.className);
  }
  function deleteClassroomWork(form: Form) {
    authenticate(form.token, "teacher");
    return workResult(() => works.deleteClassroomWork(form));
  }
  function kickStudent(form: Form) {
    const teacher = authenticate(form.token, "teacher");
    const memberId = form.memberId;
    if (
      typeof memberId !== "string" ||
      memberId.length < 1 ||
      memberId.length > 128
    )
      throw new ClassroomError(400, "학급 회원 ID를 확인할 수 없어요.");
    if (!store.kickStudent(teacher.roomKey, memberId))
      throw new ClassroomError(404, "학급 회원을 찾을 수 없어요.");
    presence.delete(memberId);
    for (const listener of studentKickedListeners) listener(memberId);
    return { kicked: true };
  }
  function onStudentKicked(listener: (memberId: string) => void) {
    studentKickedListeners.add(listener);
    return () => studentKickedListeners.delete(listener);
  }
  function saveWork(form: Form, edit: boolean) {
    const member = authenticate(form.token, "student");
    if (!hasConfirmedAllWorkshops(store.progress.read(member.id)))
      throw new ClassroomError(403, WORKSHOPS_REQUIRED_FOR_WORK);
    return workResult(() =>
      edit
        ? works.updateClassroomWork(form)
        : works.registerClassroomWork(form),
    );
  }
  return {
    list: (name: unknown) => ({ className: find(name).className }),
    create,
    join,
    resume: admission.resume,
    readActiveRoom: admission.readActiveRoom,
    readActiveRoomForTeacher: admission.readActiveRoomForTeacher,
    present,
    updateProgress,
    readProgress,
    authenticate,
    renameClassroom,
    deleteClassroomWork,
    kickStudent,
    onStudentKicked,
    registerClassroomWork: (form: Form) => saveWork(form, false),
    updateClassroomWork: (form: Form) => saveWork(form, true),
    listClassroomWorks: (form: Form) => work(form, works.listClassroomWorks),
    getClassroomWork: (form: Form) => work(form, works.getClassroomWork),
    close() {
      studentKickedListeners.clear();
      store.close();
    },
  };
}
