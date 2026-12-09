import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import {
  createRelayRoom,
  type RelayReply,
  type RelaySocket,
} from "./relayRoom.js";
import {
  decodeRelayFrame,
  parseTeacherFrame,
  type RelayHeaders,
} from "./relayProtocol.js";

const ROOM = /^\/t\/([A-Za-z0-9_-]{8,64})(\/.*)$/;
const CONNECT = /^\/connect\/([A-Za-z0-9_-]{8,64})$/;
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const FORWARDED_REQUEST_HEADERS = new Set(["content-type", "origin", "accept"]);
const SKIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "content-encoding",
]);

function relayHeaders(source: IncomingMessage["headers"]): RelayHeaders {
  const result: RelayHeaders = {};
  for (const [name, value] of Object.entries(source)) {
    if (typeof value === "string" && FORWARDED_REQUEST_HEADERS.has(name)) {
      result[name] = value;
    }
  }
  return result;
}

function responseHeaders(headers: RelayHeaders): RelayHeaders {
  const result: RelayHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (!SKIPPED_RESPONSE_HEADERS.has(name)) result[name] = value;
  }
  return result;
}

function socketAdapter(socket: WebSocket): RelaySocket {
  return {
    send(data) {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close(code = 1000, reason = "") {
      if (socket.readyState < WebSocket.CLOSING) socket.close(code, reason);
    },
  };
}

export type RelayServerOptions = { host?: string; port?: number };

export async function startRelayServer({
  host = "127.0.0.1",
  port = 0,
}: RelayServerOptions = {}) {
  const rooms = new Map<string, ReturnType<typeof createRelayRoom>>();
  const keys = new Map<string, string>();
  let sequence = 0;
  const room = (id: string) => {
    let entry = rooms.get(id);
    if (!entry) {
      entry = createRelayRoom();
      rooms.set(id, entry);
    }
    return entry;
  };
  const pathOf = (request: IncomingMessage) =>
    new URL(request.url ?? "/", `http://${host}`);

  async function handleHttp(
    request: IncomingMessage,
    response: ServerResponse,
  ) {
    const match = ROOM.exec(pathOf(request).pathname);
    if (!match) {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > MAX_BODY_BYTES) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(bytes);
    }
    const reply: RelayReply = await room(match[1]).request({
      method: request.method ?? "GET",
      path: match[2],
      headers: relayHeaders(request.headers),
      body: Buffer.concat(chunks).toString("base64"),
    });
    response.writeHead(reply.status, responseHeaders(reply.headers));
    response.end(Buffer.from(reply.body, "base64"));
  }

  const server = createServer((request, response) => {
    handleHttp(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  const sockets = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = pathOf(request);
    const connect = CONNECT.exec(url.pathname);
    if (connect) {
      const roomId = connect[1];
      const key = url.searchParams.get("key") ?? "";
      const existing = keys.get(roomId);
      if (existing !== undefined && existing !== key) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      keys.set(roomId, key);
      sockets.handleUpgrade(request, socket, head, (client) => {
        const entry = room(roomId);
        const adapter = socketAdapter(client);
        entry.attachTeacher(adapter);
        client.on("message", (data) => {
          const frame = parseTeacherFrame(decodeRelayFrame(data.toString()));
          if (frame) entry.receiveTeacher(frame);
        });
        client.on("close", () => entry.detachTeacher(adapter));
      });
      return;
    }
    const match = ROOM.exec(url.pathname);
    if (match && match[2] === "/api/classroom/presence") {
      sockets.handleUpgrade(request, socket, head, (client) => {
        const id = `w${sequence++}`;
        const entry = room(match[1]);
        entry.openStudentSocket(
          id,
          socketAdapter(client),
          match[2],
          relayHeaders(request.headers),
        );
        client.on("message", (data) =>
          entry.studentMessage(id, data.toString()),
        );
        client.on("close", () => entry.studentClose(id));
      });
      return;
    }
    socket.destroy();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  return {
    origin: `http://${host}:${address.port}`,
    async close() {
      for (const client of sockets.clients) client.terminate();
      await new Promise<void>((resolve) => sockets.close(() => resolve()));
      const closed = new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      server.closeAllConnections();
      await closed;
      rooms.clear();
    },
  };
}
