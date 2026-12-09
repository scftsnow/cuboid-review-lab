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
import { joinClassroomUrl } from "./classroomInviteContract";
import type { VerifiedStudentConnection } from "./classroomInviteClient";

// prettier-ignore
export type TeacherShareResponse = { state: "starting"; relay?: boolean; progress?: { attempt: number; total: number; protocol: "quic" | "http2"; ipv4: boolean } } | { state: "unavailable"; code: string; reason?: "start" | "unreachable" | "closed" } | { state: "ready"; relay?: boolean; studentUrl: string; qrDataUrl: string; expiresAt: string | number };

const PAGES_ORIGIN = "https://scftsnow.github.io";
const PAGES_PROJECT_PATH = "/cuboid-review-lab/";
// prettier-ignore
const unavailableShare: TeacherShareResponse = { state: "unavailable", code: "CLASSROOM_TRANSPORT_FAILED" };

export async function requestTeacherShare(
  teacherToken: string,
  retry = false,
): Promise<TeacherShareResponse> {
  try {
    const response = await fetch("/api/classroom/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: teacherToken, waitForReady: false, retry }),
      redirect: "error",
    });
    if (response.status !== 200 || response.redirected) return unavailableShare;
    const value: unknown = await response.json();
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return unavailableShare;
    }
    const result = value as Record<string, unknown>;
    switch (result.state) {
      case "starting":
        return result as TeacherShareResponse;
      case "unavailable":
        return typeof result.code === "string"
          ? (result as TeacherShareResponse)
          : unavailableShare;
      case "ready":
        return typeof result.studentUrl === "string" &&
          typeof result.qrDataUrl === "string" &&
          (typeof result.expiresAt === "string" ||
            typeof result.expiresAt === "number")
          ? (result as TeacherShareResponse)
          : unavailableShare;
    }
    return unavailableShare;
  } catch {
    return unavailableShare;
  }
}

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
  target: VerifiedStudentConnection | null,
  signal?: AbortSignal,
): Promise<T> {
  if (target && target.expiresAt <= Date.now()) {
    throw new Error("CLASSROOM_INVITE_EXPIRED");
  }
  const url = target
    ? joinClassroomUrl(target.httpsBase, `api/classroom/${action}`)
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
    target,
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
      return post<ClassroomSession>(
        "resume",
        {
          inviteCode: target.inviteCode,
          token,
          memberId,
        },
        target,
      );
    }
    return post<ClassroomSession>(
      "join",
      {
        inviteCode: target.inviteCode,
        ...profile,
      },
      target,
    );
  }
  return post<ClassroomSession>(
    role === "teacher" ? "create" : "join",
    {
      className,
      ...profile,
      token,
    },
    target,
  );
}

export function syncClassroom(
  token: string,
  pose: PlayerPose,
  signal: AbortSignal,
) {
  const target = activeRemoteTarget();
  if (target) throw new Error("CLASSROOM_UNTRUSTED_TARGET");
  return post<{ peers: ClassroomPeer[] }>(
    "presence",
    { token, ...pose },
    target,
    signal,
  );
}

export function publishStudentProgress(
  token: string,
  workshops: WorkshopProgress[],
  signal?: AbortSignal,
): Promise<{ updated: boolean }> {
  const target = activeRemoteTarget();
  return post<{ updated: boolean }>(
    "progress-update",
    { token, workshops },
    target,
    signal,
  );
}

export function readClassroomProgress(
  token: string,
  signal?: AbortSignal,
): Promise<ClassroomProgressResponse> {
  const target = activeRemoteTarget();
  return post<ClassroomProgressResponse>(
    "progress-read",
    { token },
    target,
    signal,
  );
}

export async function classroomRequest<T>(
  action: string,
  payload: object,
  signal?: AbortSignal,
) {
  return post<T>(action, payload, activeRemoteTarget(), signal);
}

export function listClassroomWorks(token: string, signal?: AbortSignal) {
  return classroomRequest<ClassroomWorkListResponse>(
    CLASSROOM_WORK_ROUTES.list,
    { token },
    signal,
  );
}

export function registerClassroomWork(
  token: string,
  request: ClassroomWorkRegisterRequest & { workId?: string },
  signal?: AbortSignal,
): Promise<ClassroomWorkRegisterResponse> {
  const route = request.workId
    ? CLASSROOM_WORK_ROUTES.update
    : CLASSROOM_WORK_ROUTES.register;
  return classroomRequest(route, { token, ...request }, signal);
}

export function getClassroomWork(
  token: string,
  workId: string,
  signal?: AbortSignal,
) {
  return classroomRequest<ClassroomWorkGetResponse>(
    CLASSROOM_WORK_ROUTES.detail,
    { token, workId },
    signal,
  );
}
