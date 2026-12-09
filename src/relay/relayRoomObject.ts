import { decodeBase64, encodeBase64 } from "./relayCodec.js";
import { createRelayRoom, type RelaySocket } from "./relayRoom.js";
import {
  decodeRelayFrame,
  parseTeacherFrame,
  type RelayHeaders,
} from "./relayProtocol.js";

const ROOM = /^\/t\/([A-Za-z0-9_-]{8,64})(\/.*)$/;
const FORWARDED_REQUEST_HEADERS = new Set(["content-type", "origin", "accept"]);
const SKIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "content-encoding",
]);

type ServerSocket = WebSocket & { accept(): void };

function upgrade(client: WebSocket): Response {
  return new Response(null, {
    status: 101,
    webSocket: client,
  } as unknown as ResponseInit);
}

function adapter(socket: ServerSocket): RelaySocket {
  return {
    send(data) {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close(code = 1000, reason = "") {
      try {
        socket.close(code, reason);
      } catch {
        // The socket is already closing.
      }
    },
  };
}

function pickHeaders(headers: Headers): RelayHeaders {
  const result: RelayHeaders = {};
  headers.forEach((value, name) => {
    if (FORWARDED_REQUEST_HEADERS.has(name)) result[name] = value;
  });
  return result;
}

function responseHeaders(headers: RelayHeaders): Headers {
  const result = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (!SKIPPED_RESPONSE_HEADERS.has(name)) result.set(name, value);
  }
  return result;
}

async function keyHash(key: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  return encodeBase64(new Uint8Array(digest));
}

export class RelayRoom {
  private room = createRelayRoom();
  private sequence = 0;

  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (/^\/connect(?:\/|$)/.test(url.pathname)) return this.connect(url);
    const match = ROOM.exec(url.pathname);
    if (!match) return new Response(null, { status: 404 });
    if (
      request.headers.get("upgrade")?.toLowerCase() === "websocket" &&
      match[2] === "/api/classroom/presence"
    )
      return this.openStudent(request, match[2]);
    return this.proxy(request, match[2]);
  }

  private async connect(url: URL): Promise<Response> {
    const hash = await keyHash(url.searchParams.get("key") ?? "");
    const stored = await this.state.storage.get<string>("key");
    if (stored !== undefined && stored !== hash)
      return new Response(null, { status: 403 });
    if (stored === undefined) await this.state.storage.put("key", hash);
    const pair = new WebSocketPair();
    const server = pair[1] as ServerSocket;
    server.accept();
    const socket = adapter(server);
    this.room.attachTeacher(socket);
    server.addEventListener("message", (event) => {
      const frame = parseTeacherFrame(decodeRelayFrame(String(event.data)));
      if (frame) this.room.receiveTeacher(frame);
    });
    server.addEventListener("close", () => this.room.detachTeacher(socket));
    return upgrade(pair[0]);
  }

  private openStudent(request: Request, path: string): Response {
    const id = `w${this.sequence++}`;
    const pair = new WebSocketPair();
    const server = pair[1] as ServerSocket;
    server.accept();
    this.room.openStudentSocket(
      id,
      adapter(server),
      path,
      pickHeaders(request.headers),
    );
    server.addEventListener("message", (event) =>
      this.room.studentMessage(id, String(event.data)),
    );
    server.addEventListener("close", () => this.room.studentClose(id));
    return upgrade(pair[0]);
  }

  private async proxy(request: Request, path: string): Promise<Response> {
    const reply = await this.room.request({
      method: request.method,
      path,
      headers: pickHeaders(request.headers),
      body: encodeBase64(new Uint8Array(await request.arrayBuffer())),
    });
    const empty =
      reply.status === 204 ||
      reply.status === 205 ||
      reply.status === 304 ||
      request.method === "HEAD";
    return new Response(
      empty ? null : (decodeBase64(reply.body).buffer as ArrayBuffer),
      {
        status: reply.status,
        headers: responseHeaders(reply.headers),
      },
    );
  }
}
