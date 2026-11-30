import type { Page, WebSocket } from "@playwright/test";
import type { PlayerPose } from "../../src/classroom/classroomContract";
import {
  isPlayerPose,
  PRESENCE_WS_PATH,
} from "../../src/classroom/classroomPresenceContract";

export type ClassroomPresenceObservation = {
  lastPose(area?: PlayerPose["area"]): PlayerPose | null;
  waitForPose(
    predicate?: (pose: PlayerPose) => boolean,
    timeoutMs?: number,
  ): Promise<PlayerPose>;
  dispose(): void;
};

type PoseWaiter = {
  predicate: (pose: PlayerPose) => boolean;
  timer: ReturnType<typeof setTimeout>;
  resolve(pose: PlayerPose): void;
  reject(error: Error): void;
};

function isPresenceSocket(socket: WebSocket): boolean {
  try {
    const url = new URL(socket.url());
    return (
      (url.protocol === "ws:" || url.protocol === "wss:") &&
      url.pathname === PRESENCE_WS_PATH &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

function parseOutboundPose(payload: string | Buffer): PlayerPose | null {
  if (typeof payload !== "string") return null;

  try {
    const frame: unknown = JSON.parse(payload);
    if (
      typeof frame !== "object" ||
      frame === null ||
      !("type" in frame) ||
      frame.type !== "pose" ||
      !isPlayerPose(frame)
    ) {
      return null;
    }

    return {
      area: frame.area,
      x: frame.x,
      z: frame.z,
      yaw: frame.yaw,
    };
  } catch {
    return null;
  }
}

export function observeClassroomPresence(
  page: Page,
): ClassroomPresenceObservation {
  let disposed = false;
  let latestPose: PlayerPose | null = null;
  const sockets = new Set<WebSocket>();
  const waiters = new Set<PoseWaiter>();

  const onFrameSent = (frame: { payload: string | Buffer }) => {
    const pose = parseOutboundPose(frame.payload);
    if (!pose || disposed) return;

    latestPose = pose;
    for (const waiter of waiters) {
      try {
        if (waiter.predicate(pose)) {
          clearTimeout(waiter.timer);
          waiters.delete(waiter);
          waiter.resolve(pose);
        }
      } catch (error) {
        clearTimeout(waiter.timer);
        waiters.delete(waiter);
        waiter.reject(
          error instanceof Error ? error : new Error("Pose predicate failed"),
        );
      }
    }
  };

  const onWebSocket = (socket: WebSocket) => {
    if (!isPresenceSocket(socket)) return;
    sockets.add(socket);
    socket.on("framesent", onFrameSent);
  };

  page.on("websocket", onWebSocket);

  return {
    lastPose(area) {
      if (!latestPose || (area && latestPose.area !== area)) return null;
      return { ...latestPose };
    },
    waitForPose(predicate = () => true, timeoutMs = 5_000) {
      if (disposed) return Promise.reject(new Error("Observation is disposed"));
      if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
        return Promise.reject(new RangeError("timeoutMs must be non-negative"));
      }

      const existing = latestPose;
      if (existing && predicate(existing))
        return Promise.resolve({ ...existing });

      return new Promise<PlayerPose>((resolve, reject) => {
        const waiter: PoseWaiter = {
          predicate,
          timer: setTimeout(() => {
            waiters.delete(waiter);
            reject(
              new Error(
                `Timed out waiting for classroom pose (${timeoutMs}ms)`,
              ),
            );
          }, timeoutMs),
          resolve,
          reject,
        };
        waiters.add(waiter);
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      page.off("websocket", onWebSocket);
      for (const socket of sockets) socket.off("framesent", onFrameSent);
      sockets.clear();
      for (const waiter of waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("Observation is disposed"));
      }
      waiters.clear();
    },
  };
}
