import WebSocket from "ws";
import { getCACertificates } from "node:tls";
import {
  decodeRelayFrame,
  parseRelayFrame,
  type RelayHeaders,
  type TeacherToRelay,
} from "../relay/relayProtocol.js";

const FORWARDED_REQUEST_HEADERS = new Set(["content-type", "origin", "accept"]);
const SKIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "content-encoding",
]);

export type RelayConnectorOptions = {
  relayBase: string;
  roomId: string;
  secret: string;
  localOrigin: string;
  fetchImpl?: typeof fetch;
  WebSocketImpl?: typeof WebSocket;
};

export type RelayConnector = {
  ready: Promise<void>;
  closed: Promise<void>;
  close(): void;
};

function pickHeaders(headers: RelayHeaders): RelayHeaders {
  const result: RelayHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (FORWARDED_REQUEST_HEADERS.has(name)) result[name] = value;
  }
  return result;
}

/** Node does not trust the Windows store by default, unlike the browser. */
function relayTlsOptions(): { ca?: string[] } {
  try {
    const system = getCACertificates("system");
    if (system.length === 0) return {};
    return { ca: [...system, ...getCACertificates("default")] };
  } catch {
    return {};
  }
}

export function connectRelay({
  relayBase,
  roomId,
  secret,
  localOrigin,
  fetchImpl = fetch,
  WebSocketImpl = WebSocket,
}: RelayConnectorOptions): RelayConnector {
  const url = new URL(`${relayBase.replace(/\/+$/, "")}/connect/${roomId}`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("key", secret);
  const socket = new WebSocketImpl(url.href, {
    handshakeTimeout: 10_000,
    ...(url.protocol === "wss:" ? relayTlsOptions() : {}),
  });
  const pairs = new Map<string, WebSocket>();
  let resolveReady!: () => void;
  let rejectReady!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  let resolveClosed!: () => void;
  const closed = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });

  socket.on("open", () => resolveReady());

  function send(frame: TeacherToRelay) {
    if (socket.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(frame));
  }

  async function forwardHttp(frame: {
    id: string;
    method: string;
    path: string;
    headers: RelayHeaders;
    body: string;
  }) {
    try {
      const response = await fetchImpl(`${localOrigin}${frame.path}`, {
        method: frame.method,
        headers: pickHeaders(frame.headers),
        body:
          frame.method === "GET" || frame.method === "HEAD"
            ? undefined
            : Buffer.from(frame.body, "base64"),
        redirect: "manual",
      });
      const headers: RelayHeaders = {};
      response.headers.forEach((value, name) => {
        if (!SKIPPED_RESPONSE_HEADERS.has(name)) headers[name] = value;
      });
      send({
        type: "http-response",
        id: frame.id,
        status: response.status,
        headers,
        body: Buffer.from(await response.arrayBuffer()).toString("base64"),
      });
    } catch {
      send({
        type: "http-response",
        id: frame.id,
        status: 502,
        headers: { "content-type": "application/json" },
        body: "",
      });
    }
  }

  function openLocalSocket(frame: {
    id: string;
    path: string;
    headers: RelayHeaders;
  }) {
    const local = new WebSocketImpl(
      `${localOrigin.replace(/^http/, "ws")}${frame.path}`,
      {
        headers: pickHeaders(frame.headers),
      },
    );
    pairs.set(frame.id, local);
    local.on("open", () => send({ type: "ws-opened", id: frame.id }));
    local.on("message", (data) =>
      send({ type: "ws-message", id: frame.id, data: data.toString() }),
    );
    local.on("close", () => {
      if (!pairs.delete(frame.id)) return;
      send({ type: "ws-closed", id: frame.id });
    });
    local.on("error", () => local.close());
  }

  socket.on("message", (data) => {
    const frame = parseRelayFrame(decodeRelayFrame(data.toString()));
    if (!frame) return;
    if (frame.type === "http-request") {
      void forwardHttp(frame);
      return;
    }
    if (frame.type === "ws-open") {
      openLocalSocket(frame);
      return;
    }
    const local = pairs.get(frame.id);
    if (!local) return;
    if (frame.type === "ws-message" && local.readyState === WebSocket.OPEN) {
      local.send(frame.data);
      return;
    }
    if (frame.type === "ws-close") {
      pairs.delete(frame.id);
      local.close();
    }
  });
  socket.on("close", () => {
    for (const local of pairs.values()) local.close();
    pairs.clear();
    rejectReady(new Error("RELAY_CONNECT_FAILED"));
    resolveClosed();
  });
  socket.on("error", () => {
    rejectReady(new Error("RELAY_CONNECT_FAILED"));
  });

  return {
    ready,
    closed,
    close() {
      socket.close();
    },
  };
}
