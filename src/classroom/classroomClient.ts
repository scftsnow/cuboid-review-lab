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
import { getActiveStudentConnection } from "./classroomPresenceClient";
import type { VerifiedStudentConnection } from "./classroomInviteClient";

const PAGES_ORIGIN = "https://scftsnow.github.io";
const PAGES_PROJECT_PATH = "/cuboid-review-lab/";

function isPagesRequest(): boolean {
  return (
    typeof globalThis.location !== "undefined" &&
    globalThis.location.origin === PAGES_ORIGIN &&
    globalThis.location.pathname.startsWith(PAGES_PROJECT_PATH)
  );
}

function activeRemoteTarget(): VerifiedStudentConnection | null {
  const target = getActiveStudentConnection();
  if (target) {
    if (target.expiresAt <= Date.now()) {
      throw new Error("CLASSROOM_INVITE_EXPIRED");
    }
    return target;
  }
  if (isPagesRequest()) throw new Error("CLASSROOM_UNTRUSTED_TARGET");
  return null;
}

async function post<T>(
  action: string,
  payload: object,
  signal?: AbortSignal,
): Promise<T> {
  const target = activeRemoteTarget();
  const url = target
    ? new URL(`/api/classroom/${action}`, target.httpsOrigin)
    : `/api/classroom/${action}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
    ...(target
      ? { credentials: "omit" as const, redirect: "error" as const }
      : {}),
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
  const target = activeRemoteTarget();
  return post<{ className: string }>(
    "find",
    target ? { inviteCode: target.inviteCode } : { className },
  );
}

export function enterClassroom(
  role: ClassroomSession["role"],
  className: string,
  profile: Profile,
  token?: string,
  memberId?: string,
) {
  const target = activeRemoteTarget();
  if (target) {
    if (role !== "student") throw new Error("CLASSROOM_WRONG_ROLE");
    if (token) {
      if (!memberId) throw new Error("CLASSROOM_FORBIDDEN");
      return post<ClassroomSession>("resume", {
        inviteCode: target.inviteCode,
        token,
        memberId,
      });
    }
    return post<ClassroomSession>("join", {
      inviteCode: target.inviteCode,
      ...profile,
    });
  }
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
  if (activeRemoteTarget()) throw new Error("CLASSROOM_UNTRUSTED_TARGET");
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
  activeRemoteTarget();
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
  activeRemoteTarget();
  return post<ClassroomProgressResponse>("progress-read", { token }, signal);
}

export function listClassroomWorks(
  token: string,
  signal?: AbortSignal,
): Promise<ClassroomWorkListResponse> {
  activeRemoteTarget();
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
  activeRemoteTarget();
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
  activeRemoteTarget();
  return post<ClassroomWorkGetResponse>(
    CLASSROOM_WORK_ROUTES.detail,
    { token, workId },
    signal,
  );
}
