import type { IncomingMessage, ServerResponse } from "node:http";
import {
  CLASSROOM_WORK_BODY_LIMIT,
  CLASSROOM_WORK_ROUTES,
} from "../classroomWorkContract";
import { CLASSROOM_ADMIN_ROUTES } from "../classroomAdminContract";
import {
  ClassroomError as HttpClassroomError,
  classroomError,
  classroomErrorPayload,
} from "./classroomErrors";
import type { createClassroomDirectory } from "./classroomDirectory";
import type { createClassroomShare } from "./classroomShare";

const PUBLIC_ORIGIN = "https://scftsnow.github.io";
type Form = Record<string, unknown>;
type Directory = ReturnType<typeof createClassroomDirectory>;
// prettier-ignore
type Share = ReturnType<typeof createClassroomShare> & { issue(token: unknown, waitForReady?: boolean, retry?: boolean): ReturnType<ReturnType<typeof createClassroomShare>["issue"]> };
// prettier-ignore
type Route = { limit?: number; allow: readonly string[]; run: (form: Form) => unknown };
function send(response: ServerResponse, status: number, payload?: unknown) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(payload === undefined ? undefined : JSON.stringify(payload));
}
async function readForm(
  request: IncomingMessage,
  limit: number,
): Promise<Form> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) {
      request.resume();
      throw new HttpClassroomError(
        413,
        limit === CLASSROOM_WORK_BODY_LIMIT
          ? "작품 내용이 너무 커요."
          : "입력 내용이 너무 길어요.",
      );
    }
    chunks.push(bytes);
  }
  let value: unknown;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpClassroomError(400, "보낸 내용을 읽을 수 없어요.");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new HttpClassroomError(400, "보낸 내용을 확인해 주세요.");
  return value as Form;
}
function pathOf(request: IncomingMessage) {
  return URL.parse(request.url ?? "/", "http://localhost");
}
function errorPayload(error: unknown) {
  const payload = classroomErrorPayload(error);
  if (
    payload.status !== 500 ||
    !(error instanceof Error) ||
    !("status" in error) ||
    typeof error.status !== "number"
  )
    return payload;
  return { ...payload, status: error.status };
}
export function createClassroomRoutes({
  directory,
  share,
  mode,
  allowedOrigin,
}: {
  directory: Directory;
  share?: Share;
  mode: "vite" | "teacher" | "public";
  allowedOrigin?: string;
}) {
  const origin =
    mode === "public" ? (allowedOrigin ?? PUBLIC_ORIGIN) : undefined;
  if (mode === "public" && origin !== PUBLIC_ORIGIN)
    throw new Error("Public classroom origin must use the fixed student site.");
  const routes: Record<string, Route> = {
    find: { allow: ["vite"], run: (form) => directory.list(form.className) },
    create: {
      allow: ["vite", "teacher"],
      run: (form) => {
        if (mode === "teacher" && Object.hasOwn(form, "token"))
          directory.authenticate(form.token, "teacher");
        return directory.create(form);
      },
    },
    join: { allow: ["vite"], run: directory.join },
    presence: {
      allow: ["vite"],
      run: (form) => directory.present(form),
    },
    "progress-update": {
      allow: ["vite", "public"],
      run: directory.updateProgress,
    },
    "progress-read": {
      allow: ["vite", "teacher"],
      run: directory.readProgress,
    },
    // prettier-ignore
    [CLASSROOM_WORK_ROUTES.register]: { limit: CLASSROOM_WORK_BODY_LIMIT, allow: ["vite", "teacher", "public"], run: directory.registerClassroomWork },
    // prettier-ignore
    [CLASSROOM_WORK_ROUTES.update]: { limit: CLASSROOM_WORK_BODY_LIMIT, allow: ["vite", "teacher", "public"], run: directory.updateClassroomWork },
    [CLASSROOM_WORK_ROUTES.list]: {
      allow: ["vite", "teacher", "public"],
      run: directory.listClassroomWorks,
    },
    [CLASSROOM_WORK_ROUTES.detail]: {
      allow: ["vite", "teacher", "public"],
      run: directory.getClassroomWork,
    },
    // prettier-ignore
    [CLASSROOM_WORK_ROUTES.delete]: { allow: ["vite", "teacher", "public"], run: directory.deleteClassroomWork },
  };
  const adminRoutes = [
    [CLASSROOM_ADMIN_ROUTES.rename, directory.renameClassroom],
    [CLASSROOM_ADMIN_ROUTES.kickStudent, directory.kickStudent],
  ] as const;
  if (mode !== "public")
    for (const [name, run] of adminRoutes)
      routes[name] = { allow: ["vite", "teacher"], run };
  if (mode === "teacher") {
    // prettier-ignore
    routes.share = { allow: ["teacher"], run: (form) => share?.issue(form.token, form.waitForReady !== false, form.retry === true) ?? classroomError("TUNNEL_NOT_READY") };
  }
  if (mode === "public") {
    const activeRoom = (form: Form) => {
      if (typeof form.inviteCode !== "string")
        throw classroomError("CLASSROOM_FORBIDDEN");
      if (!share) throw classroomError("TUNNEL_NOT_READY");
      return share.requireInvite(form.inviteCode);
    };
    routes.proof = {
      allow: ["public"],
      run: (form) => {
        if (typeof form.nonce !== "string")
          throw classroomError("CLASSROOM_UNTRUSTED_TARGET");
        return share?.probe(form.nonce) ?? classroomError("TUNNEL_NOT_READY");
      },
    };
    routes.find = {
      allow: ["public"],
      run: (form) => {
        const active = activeRoom(form);
        return { className: active.className, classroomId: active.classroomId };
      },
    };
    routes.join = {
      allow: ["public"],
      run: (form) => {
        const active = activeRoom(form);
        if (Object.hasOwn(form, "token"))
          throw classroomError("CLASSROOM_FORBIDDEN");
        const student: Form = { ...form, className: active.className };
        delete student.inviteCode;
        return directory.join({ ...student, roomKey: active.roomKey });
      },
    };
    routes.resume = {
      allow: ["public"],
      run: (form) => {
        const active = activeRoom(form);
        if (typeof form.memberId !== "string")
          throw classroomError("CLASSROOM_FORBIDDEN");
        return directory.resume(
          active.roomKey,
          active.classroomId,
          form.token,
          form.memberId,
        );
      },
    };
    for (const name of [
      "progress-update",
      CLASSROOM_WORK_ROUTES.register,
      CLASSROOM_WORK_ROUTES.list,
      CLASSROOM_WORK_ROUTES.detail,
      CLASSROOM_WORK_ROUTES.delete,
    ]) {
      const route = routes[name];
      if (route) {
        const run = route.run;
        route.run = (form) => {
          directory.authenticate(form.token, "student");
          return run(form);
        };
      }
    }
  }
  return function classroomRoutes(
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) {
    const url = pathOf(request);
    if (!url || !url.pathname.startsWith("/api/classroom/")) return next();
    const routeName = url.pathname.slice("/api/classroom/".length);
    const route = routes[routeName];
    const requestOrigin = request.headers.origin;
    if (mode === "public" && requestOrigin === origin) {
      response.setHeader("Access-Control-Allow-Origin", PUBLIC_ORIGIN);
      response.setHeader("Vary", "Origin");
    } else if (mode === "public") {
      send(response, 403, {
        code: "CLASSROOM_UNTRUSTED_TARGET",
        message: "학급 주소를 확인할 수 없어요. 새 QR을 스캔해 주세요.",
      });
      return;
    }
    if (request.method === "OPTIONS") {
      if (mode !== "public" || !route?.allow.includes("public")) {
        send(response, 404, { message: "요청한 학급 기능을 찾을 수 없어요." });
        return;
      }
      response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
      response.writeHead(204, { "Cache-Control": "no-store" });
      response.end();
      return;
    }
    if (request.method !== "POST" || !route?.allow.includes(mode)) {
      send(response, 404, { message: "요청한 학급 기능을 찾을 수 없어요." });
      return;
    }
    void readForm(request, route.limit ?? 12 * 1024)
      .then(async (form) => {
        const result = await route.run(form);
        send(response, routeName === "create" ? 201 : 200, result);
      })
      .catch((error: unknown) => {
        const payload = errorPayload(error);
        send(response, payload.status, {
          code: payload.code,
          message: payload.message,
        });
      });
  };
}
