import { homedir } from "node:os";
import { Server } from "node:http";
import { join } from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { createClassroomDirectory } from "./classroomDirectory";
import { attachClassroomPresenceSocket } from "./classroomPresenceSocket";
import { createClassroomRoutes } from "./classroomRoutes";
import { openClassroomStore } from "./classroomStore";

export function classroomPlugin(): Plugin {
  const installed = new WeakSet<object>();

  function install(server: Pick<ViteDevServer, "httpServer" | "middlewares">) {
    const httpServer = server.httpServer;
    if (!httpServer || installed.has(httpServer)) return;
    if (!(httpServer instanceof Server)) {
      throw new Error("Classroom presence requires a Node HTTP server.");
    }
    installed.add(httpServer);

    const dataHome =
      process.env.LOCALAPPDATA ??
      process.env.XDG_DATA_HOME ??
      join(homedir(), ".local", "share");
    const path =
      process.env.BOXCRAFT_CLASSROOM_DB_PATH ??
      join(dataHome, "Boxcraft", "classrooms.sqlite");
    const store = openClassroomStore(path);
    const directory = createClassroomDirectory(store);
    const closePresence = attachClassroomPresenceSocket(httpServer, {
      directory,
    }).close;

    server.middlewares.use((request, response, next) => {
      const path = (request.url ?? "/").split("?")[0];
      if (
        request.method === "GET" &&
        (path === "/teacher" || path === "/student")
      ) {
        response.writeHead(302, { Location: path + "/" });
        response.end();
        return;
      }
      next();
    });
    server.middlewares.use(createClassroomRoutes({ directory, mode: "vite" }));

    let closed = false;
    httpServer.once("close", () => {
      if (closed) return;
      closed = true;
      void closePresence().finally(() => store.close());
    });
  }

  return {
    name: "boxcraft-classroom",
    configureServer: install,
    configurePreviewServer: install,
  };
}
