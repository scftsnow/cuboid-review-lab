import type { IncomingMessage, Server } from "node:http";
import WebSocket, { WebSocketServer, type RawData } from "ws";
import type { ClassroomRole, PlayerPose } from "../classroomContract";
import {
  parsePresenceClientFrame,
  presenceErrorFrame,
  PRESENCE_WS_PATH,
} from "../classroomPresenceContract";
import type { createClassroomDirectory } from "./classroomDirectory";

type Directory = ReturnType<typeof createClassroomDirectory>;
type PresenceDirectory = Pick<
  Directory,
  "authenticate" | "present" | "onStudentKicked"
>;
type Session = {
  token: string;
  memberId: string;
  role: ClassroomRole;
  pose?: PlayerPose;
};

function validOrigin(origin: string | undefined, request: IncomingMessage) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = request.headers.host;
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === origin &&
      parsed.host === host
    );
  } catch {
    return false;
  }
}

function pathOf(request: IncomingMessage, path: string) {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    return url.pathname === path && url.search === "";
  } catch {
    return false;
  }
}

function send(socket: WebSocket, value: unknown) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
}

function fail(
  socket: WebSocket,
  code: Parameters<typeof presenceErrorFrame>[0],
) {
  send(socket, presenceErrorFrame(code));
  socket.close(1008);
}

function textOf(data: RawData, isBinary: boolean): string | null {
  if (isBinary) return null;
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return data.toString("utf8");
}

function statusOf(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
  )
    return error.status;
  return 500;
}

export function attachClassroomPresenceSocket(
  server: Server,
  {
    directory,
    allowedOrigin,
    role,
    path = PRESENCE_WS_PATH,
  }: {
    directory: PresenceDirectory;
    allowedOrigin?: string;
    role?: ClassroomRole;
    path?: string;
  },
) {
  const sockets = new Map<WebSocket, Session>();
  const activeSockets = new Map<string, WebSocket>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const unsubscribeFromStudentKicks = directory.onStudentKicked((memberId) => {
    for (const [client, session] of sockets) {
      if (session.memberId !== memberId) continue;
      fail(client, "CLASSROOM_FORBIDDEN");
      sockets.delete(client);
      if (activeSockets.get(memberId) === client)
        activeSockets.delete(memberId);
    }
  });

  function reject(socket: import("node:stream").Duplex, status: number) {
    socket.write(
      `HTTP/1.1 ${status} ${status === 403 ? "Forbidden" : "Bad Request"}\r\nConnection: close\r\n\r\n`,
    );
    socket.destroy();
  }

  function handleUpgrade(
    request: IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer,
  ) {
    const requestPath = pathOf(request, path);
    if (!requestPath) {
      if ((request.url ?? "").split("?")[0] === path) reject(socket, 400);
      return;
    }
    const origin = request.headers.origin;
    const originAllowed = allowedOrigin
      ? origin === allowedOrigin
      : validOrigin(origin, request);
    if (!originAllowed) {
      reject(socket, 403);
      return;
    }
    if (
      (allowedOrigin === undefined) !== (role === undefined) ||
      (role !== undefined && role !== "student" && role !== "teacher")
    ) {
      reject(socket, 403);
      return;
    }
    wss.handleUpgrade(request, socket, head, (client) => {
      wss.emit("connection", client, request);
    });
  }

  function broadcast(changed: WebSocket) {
    const sessions = [...sockets.entries()];
    const changedIndex = sessions.findIndex(([client]) => client === changed);
    if (changedIndex > 0) sessions.unshift(...sessions.splice(changedIndex, 1));
    for (const [client, session] of sessions) {
      if (!session.pose || activeSockets.get(session.memberId) !== client)
        continue;
      try {
        const { peers } = directory.present(
          { token: session.token, ...session.pose },
          session.role,
        );
        send(client, { type: "peers", peers });
      } catch (error) {
        const status = statusOf(error);
        fail(
          client,
          status === 400
            ? "PRESENCE_INVALID_FRAME"
            : status === 403
              ? "CLASSROOM_WRONG_ROLE"
              : status === 401
                ? "CLASSROOM_FORBIDDEN"
                : "CLASSROOM_STORAGE_FAILED",
        );
        sockets.delete(client);
      }
    }
  }

  wss.on("connection", (client) => {
    client.on("message", (data, isBinary) => {
      const text = textOf(data, isBinary);
      let raw: unknown;
      try {
        raw = text === null ? null : JSON.parse(text);
      } catch {
        raw = null;
      }
      const frame = parsePresenceClientFrame(raw);
      if (!frame) {
        fail(client, "PRESENCE_INVALID_FRAME");
        return;
      }

      const current = sockets.get(client);
      if (frame.type === "auth") {
        if (current) {
          fail(client, "PRESENCE_INVALID_FRAME");
          return;
        }
        try {
          const member = directory.authenticate(frame.token, role);
          sockets.set(client, {
            token: frame.token,
            memberId: member.id,
            role: member.role,
          });
          activeSockets.set(member.id, client);
          send(client, { type: "ready", memberId: member.id });
        } catch (error) {
          const status = statusOf(error);
          fail(
            client,
            status === 403
              ? "CLASSROOM_WRONG_ROLE"
              : status === 401
                ? "CLASSROOM_FORBIDDEN"
                : "CLASSROOM_STORAGE_FAILED",
          );
        }
        return;
      }

      if (!current) {
        fail(client, "CLASSROOM_FORBIDDEN");
        return;
      }
      current.pose = frame;
      broadcast(client);
    });
    function removeClient() {
      const session = sockets.get(client);
      sockets.delete(client);
      if (session && activeSockets.get(session.memberId) === client)
        activeSockets.delete(session.memberId);
    }
    client.on("close", removeClient);
    client.on("error", removeClient);
  });

  server.on("upgrade", handleUpgrade);
  return {
    async close() {
      server.off("upgrade", handleUpgrade);
      unsubscribeFromStudentKicks();
      for (const client of wss.clients) client.terminate();
      sockets.clear();
      activeSockets.clear();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
