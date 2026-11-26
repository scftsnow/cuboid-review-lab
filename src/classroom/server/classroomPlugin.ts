import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import {
  CLASSROOM_WORK_BODY_LIMIT,
  CLASSROOM_WORK_ROUTES,
} from "../classroomWorkContract";
import { ClassroomError, createClassroomDirectory } from "./classroomDirectory";
import { openClassroomStore } from "./classroomStore";

const apiRoot = "/api/classroom/";
const maxBody = 12 * 1024;
type Form = Record<string, unknown>;
type Route = {
  run: (form: Form) => unknown;
  limit: number;
};

function answer(response: ServerResponse, status: number, payload: unknown) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

async function fields(
  request: IncomingMessage,
  limit: number,
): Promise<Record<string, unknown>> {
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > limit) {
      const message =
        limit === CLASSROOM_WORK_BODY_LIMIT
          ? "작품 내용이 너무 커요."
          : "입력 내용이 너무 길어요.";
      throw new ClassroomError(413, message);
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new ClassroomError(400, "보낸 내용을 읽을 수 없어요.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ClassroomError(400, "보낸 내용을 확인해 주세요.");
  }
  return parsed as Record<string, unknown>;
}

function classroomMiddleware(
  directory: ReturnType<typeof createClassroomDirectory>,
) {
  const routes: Record<string, Route> = {
    find: {
      run: (form) => directory.list(form.className),
      limit: maxBody,
    },
    create: { run: directory.create, limit: maxBody },
    join: { run: directory.join, limit: maxBody },
    presence: { run: directory.present, limit: maxBody },
    "progress-update": { run: directory.updateProgress, limit: maxBody },
    "progress-read": { run: directory.readProgress, limit: maxBody },
    [CLASSROOM_WORK_ROUTES.list]: {
      run: directory.listClassroomWorks,
      limit: maxBody,
    },
    [CLASSROOM_WORK_ROUTES.register]: {
      run: (form) => {
        const { workId, title, authorName } =
          directory.registerClassroomWork(form);
        return { workId, title, authorName };
      },
      limit: CLASSROOM_WORK_BODY_LIMIT,
    },
    [CLASSROOM_WORK_ROUTES.detail]: {
      run: directory.getClassroomWork,
      limit: maxBody,
    },
  };

  return function middleware(
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) {
    const path = (request.url ?? "/").split("?")[0];
    if (
      request.method === "GET" &&
      (path === "/teacher" || path === "/student")
    ) {
      response.writeHead(302, { Location: path + "/" });
      response.end();
      return;
    }
    if (!path.startsWith(apiRoot)) return next();
    const route = path.slice(apiRoot.length);
    const selected = routes[route];
    if (request.method !== "POST" || selected === undefined) {
      answer(response, 404, { message: "요청한 학급 기능을 찾을 수 없어요." });
      return;
    }
    void fields(request, selected.limit)
      .then((form) =>
        answer(response, route === "create" ? 201 : 200, selected.run(form)),
      )
      .catch((error: unknown) => {
        if (error instanceof ClassroomError) {
          answer(response, error.status, { message: error.message });
        } else {
          console.error("CLASSROOM_REQUEST_FAILED", route);
          answer(response, 500, { message: "학급에 연결하지 못했어요." });
        }
      });
  };
}

export function classroomPlugin(): Plugin {
  function install(server: Pick<ViteDevServer, "httpServer" | "middlewares">) {
    const dataHome =
      process.env.LOCALAPPDATA ??
      process.env.XDG_DATA_HOME ??
      join(homedir(), ".local", "share");
    const path =
      process.env.BOXCRAFT_CLASSROOM_DB_PATH ??
      join(dataHome, "Boxcraft", "classrooms.sqlite");
    const store = openClassroomStore(path);
    const directory = createClassroomDirectory(store);
    server.httpServer?.once("close", store.close);
    server.middlewares.use(classroomMiddleware(directory));
  }
  return {
    name: "boxcraft-classroom",
    configureServer: install,
    configurePreviewServer: install,
  };
}
