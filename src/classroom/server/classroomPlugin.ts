import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { ClassroomError, createClassroomDirectory } from "./classroomDirectory";

const apiRoot = "/api/classroom/";
const maxBody = 12 * 1024;

function answer(response: ServerResponse, status: number, payload: unknown) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

async function fields(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBody)
      throw new ClassroomError(413, "입력 내용이 너무 길어요.");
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
  const routes = {
    find: (form: Record<string, unknown>) => directory.list(form.className),
    create: directory.create,
    join: directory.join,
    presence: directory.present,
    "progress-update": directory.updateProgress,
    "progress-read": directory.readProgress,
  };
  const isRoute = (path: string): path is keyof typeof routes =>
    Object.hasOwn(routes, path);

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
    if (request.method !== "POST" || !isRoute(route)) {
      answer(response, 404, { message: "요청한 학급 기능을 찾을 수 없어요." });
      return;
    }
    void fields(request)
      .then((form) =>
        answer(response, route === "create" ? 201 : 200, routes[route](form)),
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
    const directory = createClassroomDirectory(path);
    server.httpServer?.once("close", directory.close);
    server.middlewares.use(classroomMiddleware(directory));
  }
  return {
    name: "boxcraft-classroom",
    configureServer: install,
    configurePreviewServer: install,
  };
}
