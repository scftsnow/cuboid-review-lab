import type {
  RelayHeaders,
  RelayToTeacher,
  TeacherToRelay,
} from "./relayProtocol.js";

export type RelaySocket = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
};

export type RelayReply = {
  status: number;
  headers: RelayHeaders;
  body: string;
};

type Pending = {
  finish: (reply: RelayReply) => void;
  timer: ReturnType<typeof setTimeout>;
};

type StudentSocket = {
  socket: RelaySocket;
  open: boolean;
  queue: string[];
};

const UNAVAILABLE: RelayReply = {
  status: 503,
  headers: { "content-type": "application/json" },
  body: "",
};

export type RelayRoomOptions = {
  requestTimeoutMs?: number;
  maxPending?: number;
  maxSockets?: number;
};

export function createRelayRoom({
  requestTimeoutMs = 60_000,
  maxPending = 64,
  maxSockets = 256,
}: RelayRoomOptions = {}) {
  let teacher: RelaySocket | null = null;
  let sequence = 0;
  const pending = new Map<string, Pending>();
  const sockets = new Map<string, StudentSocket>();

  function send(frame: RelayToTeacher) {
    teacher?.send(JSON.stringify(frame));
  }

  function finish(id: string, reply: RelayReply) {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.finish(reply);
  }

  function closeStudent(id: string, code = 1000) {
    const entry = sockets.get(id);
    if (!entry) return;
    sockets.delete(id);
    entry.socket.close(code);
  }

  function attachTeacher(socket: RelaySocket) {
    if (teacher) teacher.close(4001, "replaced");
    teacher = socket;
  }

  function detachTeacher(socket: RelaySocket) {
    if (teacher !== socket) return;
    teacher = null;
    for (const id of [...pending.keys()]) finish(id, UNAVAILABLE);
    for (const id of [...sockets.keys()]) closeStudent(id, 1012);
  }

  function request({
    method,
    path,
    headers,
    body,
  }: {
    method: string;
    path: string;
    headers: RelayHeaders;
    body: string;
  }): Promise<RelayReply> {
    if (!teacher) return Promise.resolve(UNAVAILABLE);
    if (pending.size >= maxPending)
      return Promise.resolve({ ...UNAVAILABLE, status: 429 });
    const id = `h${sequence++}`;
    return new Promise((resolve) => {
      const timer = setTimeout(
        () => finish(id, { ...UNAVAILABLE, status: 504 }),
        requestTimeoutMs,
      );
      pending.set(id, { finish: resolve, timer });
      send({ type: "http-request", id, method, path, headers, body });
    });
  }

  function openStudentSocket(
    id: string,
    socket: RelaySocket,
    path: string,
    headers: RelayHeaders,
  ) {
    if (!teacher || sockets.size >= maxSockets) {
      socket.close(1013);
      return;
    }
    sockets.set(id, { socket, open: false, queue: [] });
    send({ type: "ws-open", id, path, headers });
  }

  function studentMessage(id: string, data: string) {
    const entry = sockets.get(id);
    if (!entry) return;
    if (!entry.open) {
      if (entry.queue.length < 128) entry.queue.push(data);
      return;
    }
    send({ type: "ws-message", id, data });
  }

  function studentClose(id: string) {
    if (!sockets.delete(id)) return;
    send({ type: "ws-close", id });
  }

  function receiveTeacher(frame: TeacherToRelay) {
    if (frame.type === "http-response") {
      finish(frame.id, {
        status: frame.status,
        headers: frame.headers,
        body: frame.body,
      });
      return;
    }
    const entry = sockets.get(frame.id);
    if (!entry) return;
    if (frame.type === "ws-opened") {
      entry.open = true;
      for (const data of entry.queue.splice(0))
        send({ type: "ws-message", id: frame.id, data });
      return;
    }
    if (frame.type === "ws-message") {
      entry.socket.send(frame.data);
      return;
    }
    closeStudent(frame.id);
  }

  return {
    attachTeacher,
    detachTeacher,
    request,
    openStudentSocket,
    studentMessage,
    studentClose,
    receiveTeacher,
    teacherConnected: () => teacher !== null,
  };
}
