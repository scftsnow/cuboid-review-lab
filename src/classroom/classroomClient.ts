import type {
  ClassroomPeer,
  ClassroomSession,
  PlayerPose,
  Profile,
} from "./classroomContract";
import type {
  ClassroomProgressResponse,
  WorkshopProgress,
} from "./classroomProgressContract";
import {
  CLASSROOM_WORK_ROUTES,
  type ClassroomWorkDetail as ClassroomWorkGetResponse,
  type ClassroomWorkListResponse,
  type ClassroomWorkRegistration as ClassroomWorkRegisterRequest,
  type ClassroomWorkSummary as ClassroomWorkRegisterResponse,
} from "./classroomWorkContract";

async function post<T>(
  action: string,
  payload: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/classroom/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      typeof data?.message === "string"
        ? data.message
        : "학급에 연결하지 못했어요.",
    );
  }
  return data as T;
}

export function findClassroom(className: string) {
  return post<{ className: string }>("find", { className });
}

export function enterClassroom(
  role: ClassroomSession["role"],
  className: string,
  profile: Profile,
  token?: string,
) {
  return post<ClassroomSession>(role === "teacher" ? "create" : "join", {
    className,
    ...profile,
    token,
  });
}

export function syncClassroom(
  token: string,
  pose: PlayerPose,
  signal: AbortSignal,
) {
  return post<{ peers: ClassroomPeer[] }>(
    "presence",
    { token, ...pose },
    signal,
  );
}

export function publishStudentProgress(
  token: string,
  workshops: WorkshopProgress[],
  signal?: AbortSignal,
): Promise<{ updated: boolean }> {
  return post<{ updated: boolean }>(
    "progress-update",
    { token, workshops },
    signal,
  );
}

export function readClassroomProgress(
  token: string,
  signal?: AbortSignal,
): Promise<ClassroomProgressResponse> {
  return post<ClassroomProgressResponse>("progress-read", { token }, signal);
}

export function listClassroomWorks(
  token: string,
  signal?: AbortSignal,
): Promise<ClassroomWorkListResponse> {
  return post<ClassroomWorkListResponse>(
    CLASSROOM_WORK_ROUTES.list,
    { token },
    signal,
  );
}

export function registerClassroomWork(
  token: string,
  request: ClassroomWorkRegisterRequest,
  signal?: AbortSignal,
): Promise<ClassroomWorkRegisterResponse> {
  return post<ClassroomWorkRegisterResponse>(
    CLASSROOM_WORK_ROUTES.register,
    { token, ...request },
    signal,
  );
}

export function getClassroomWork(
  token: string,
  workId: string,
  signal?: AbortSignal,
): Promise<ClassroomWorkGetResponse> {
  return post<ClassroomWorkGetResponse>(
    CLASSROOM_WORK_ROUTES.detail,
    { token, workId },
    signal,
  );
}
