import type {
  ClassroomSession,
  PlayerPose,
  ClassroomPeer,
} from "./classroomContract";
import {
  isPlayerPose,
  parsePresenceServerFrame,
  PRESENCE_WS_PATH,
  type PresenceServerFrame,
} from "./classroomPresenceContract";
import { joinClassroomUrl } from "./classroomInviteContract";
import type { VerifiedStudentConnection } from "./classroomInviteClient";

export type PresenceClientState =
  "connecting" | "ready" | "reconnecting" | "closed" | { error: string };

export type PresenceHandle = {
  sendPose(pose: PlayerPose): void;
  close(): void;
};

type PresenceOptions = {
  session: ClassroomSession;
  onPeers: (peers: ClassroomPeer[]) => void;
  onState?: (state: PresenceClientState) => void;
};

type Connection = PresenceHandle & { closed: boolean };

const MAX_RECONNECTS = 3;
const RETRY_DELAYS_MS = [250, 500, 1000] as const;
let activeTarget: VerifiedStudentConnection | null = null;
let activeConnection: Connection | null = null;

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
  );
}

function freezeTarget(
  target: VerifiedStudentConnection,
): VerifiedStudentConnection {
  const base = new URL(target.httpsBase);
  const canonical = base.origin + base.pathname.replace(/\/+$/, "");
  const expectedWss = joinClassroomUrl(
    target.httpsBase.replace(/^https:/, "wss:"),
    PRESENCE_WS_PATH,
  );
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    canonical !== target.httpsBase ||
    target.wssUrl !== expectedWss ||
    !target.installationId ||
    !target.classroomId ||
    !target.runId ||
    !target.inviteCode ||
    !Number.isFinite(target.expiresAt) ||
    target.expiresAt <= Date.now()
  )
    throw new Error("CLASSROOM_UNTRUSTED_TARGET");
  return Object.freeze({ ...target });
}

/** Retains the one verified remote target for this page. Null clears it. */
export function setActiveStudentConnection(
  target: VerifiedStudentConnection | null,
): void {
  if (activeConnection) activeConnection.close();
  activeConnection = null;
  activeTarget = null;
  if (target !== null) activeTarget = freezeTarget(target);
}

export function getActiveStudentConnection(): VerifiedStudentConnection | null {
  return activeTarget;
}

function resolveSocketUrl(session: ClassroomSession): string {
  if (activeTarget) {
    if (session.role !== "student") throw new Error("CLASSROOM_WRONG_ROLE");
    if (activeTarget.expiresAt <= Date.now()) {
      setActiveStudentConnection(null);
      throw new Error("CLASSROOM_INVITE_EXPIRED");
    }
    return activeTarget.wssUrl;
  }
  const page = new URL(globalThis.location.href);
  if (!isLoopbackHost(page.hostname))
    throw new Error("CLASSROOM_UNTRUSTED_TARGET");
  if (session.role !== "teacher" && session.role !== "student") {
    throw new Error("CLASSROOM_WRONG_ROLE");
  }
  const scheme = page.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${page.host}${PRESENCE_WS_PATH}`;
}

function parseFrame(data: unknown): PresenceServerFrame | null {
  if (typeof data !== "string") return null;
  try {
    return parsePresenceServerFrame(JSON.parse(data));
  } catch {
    return null;
  }
}

/** Owns one authenticated native socket, latest pose and bounded reconnects. */
export function openClassroomPresence({
  session,
  onPeers,
  onState,
}: PresenceOptions): PresenceHandle {
  if (!session.token || !session.id) throw new Error("CLASSROOM_FORBIDDEN");
  if (activeConnection) activeConnection.close();

  const url = resolveSocketUrl(session);
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retries = 0;
  let ready = false;
  let pendingPose: PlayerPose | null = null;
  let latestPose: PlayerPose | null = null;
  let stopped = false;

  const handle: Connection = {
    closed: false,
    sendPose(pose) {
      if (stopped || handle.closed) return;
      if (!isPlayerPose(pose)) {
        onState?.({ error: "PRESENCE_INVALID_FRAME" });
        return;
      }
      pendingPose = Object.freeze({ ...pose });
      latestPose = pendingPose;
      flushPose();
    },
    close() {
      if (stopped) return;
      stopped = true;
      handle.closed = true;
      ready = false;
      pendingPose = null;
      latestPose = null;
      if (retryTimer !== null) clearTimeout(retryTimer);
      retryTimer = null;
      const closing = socket;
      socket = null;
      if (closing && closing.readyState < WebSocket.CLOSING) closing.close();
      if (activeConnection === handle) activeConnection = null;
      onState?.("closed");
    },
  };
  activeConnection = handle;

  function flushPose(): void {
    if (!ready || !pendingPose || socket?.readyState !== WebSocket.OPEN) return;
    const frame = JSON.stringify({ type: "pose", ...pendingPose });
    pendingPose = null;
    socket.send(frame);
  }

  function fail(code: string, clearTarget = false): void {
    onState?.({ error: code });
    if (clearTarget && activeTarget) setActiveStudentConnection(null);
    handle.close();
  }

  function reconnect(): void {
    if (stopped || retryTimer !== null) return;
    ready = false;
    pendingPose = latestPose;
    const staleSocket = socket;
    socket = null;
    if (staleSocket && staleSocket.readyState < WebSocket.CLOSING)
      staleSocket.close();
    if (retries >= MAX_RECONNECTS) {
      fail("CLASSROOM_TRANSPORT_FAILED");
      return;
    }
    onState?.("reconnecting");
    const delay = RETRY_DELAYS_MS[retries++];
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  }

  function onServerFrame(frame: PresenceServerFrame): void {
    if (frame.type === "ready") {
      ready = true;
      onState?.("ready");
      flushPose();
    } else if (frame.type === "peers") {
      onPeers(frame.peers);
    } else if (
      frame.code === "CLASSROOM_FORBIDDEN" ||
      frame.code === "CLASSROOM_INVITE_EXPIRED" ||
      frame.code === "CLASSROOM_UNTRUSTED_TARGET"
    ) {
      fail(frame.code, true);
    } else if (frame.code === "CLASSROOM_TRANSPORT_FAILED") {
      reconnect();
    } else {
      fail(frame.code);
    }
  }

  function connect(): void {
    if (stopped) return;
    if (activeTarget && activeTarget.expiresAt <= Date.now()) {
      fail("CLASSROOM_INVITE_EXPIRED", true);
      return;
    }
    onState?.(retries === 0 ? "connecting" : "reconnecting");
    const next = new WebSocket(url);
    socket = next;
    next.addEventListener("open", () => {
      if (stopped || socket !== next) return;
      next.send(JSON.stringify({ type: "auth", token: session.token }));
    });
    next.addEventListener("message", (event) => {
      if (stopped || socket !== next) return;
      const frame = parseFrame(event.data);
      if (!frame) {
        fail("PRESENCE_INVALID_FRAME");
        return;
      }
      onServerFrame(frame);
    });
    next.addEventListener("error", () => {
      if (!stopped && socket === next) reconnect();
    });
    next.addEventListener("close", () => {
      if (!stopped && socket === next) reconnect();
    });
  }

  onState?.("connecting");
  connect();
  return handle;
}
