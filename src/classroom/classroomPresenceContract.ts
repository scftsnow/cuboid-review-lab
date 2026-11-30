import type {
  ClassroomArea,
  ClassroomPeer,
  PlayerPose,
  Profile,
} from "./classroomContract";
import { getAvatar } from "./avatarChoices";

export const PRESENCE_WS_PATH = "/api/classroom/presence";

export const CLASSROOM_ERROR_CODES = [
  "CLASSROOM_WRONG_ROLE",
  "CLASSROOM_FORBIDDEN",
  "CLASSROOM_INVITE_EXPIRED",
  "CLASSROOM_UNTRUSTED_TARGET",
  "CLASSROOM_TRANSPORT_FAILED",
  "CLASSROOM_STORAGE_FAILED",
  "TEACHER_HOST_START_FAILED",
  "TUNNEL_NOT_READY",
  "PRESENCE_INVALID_FRAME",
  "INSTALL_ASSET_VERIFY_FAILED",
] as const;

export type ClassroomErrorCode = (typeof CLASSROOM_ERROR_CODES)[number];

export type PresenceAuthFrame = { type: "auth"; token: string };
export type PresencePoseFrame = { type: "pose" } & PlayerPose;
export type PresenceClientFrame = PresenceAuthFrame | PresencePoseFrame;

export type PresenceReadyFrame = { type: "ready"; memberId: string };
export type PresencePeersFrame = { type: "peers"; peers: ClassroomPeer[] };
export type PresenceErrorFrame = {
  type: "error";
  code: ClassroomErrorCode;
};
export type PresenceServerFrame =
  PresenceReadyFrame | PresencePeersFrame | PresenceErrorFrame;

export type PresenceFrame = PresenceClientFrame | PresenceServerFrame;

export type PresenceObservationFrame =
  | { type: "auth"; hasToken: true }
  | PresencePoseFrame
  | PresenceReadyFrame
  | PresencePeersFrame
  | PresenceErrorFrame;

const supportedAreas: readonly ClassroomArea[] = ["village", "workshop"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isClassroomArea(value: unknown): value is ClassroomArea {
  return (
    typeof value === "string" && supportedAreas.some((area) => area === value)
  );
}

export function isPlayerPose(value: unknown): value is PlayerPose {
  return (
    isRecord(value) &&
    isClassroomArea(value.area) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.z) &&
    isFiniteNumber(value.yaw)
  );
}

export function isClassroomErrorCode(
  value: unknown,
): value is ClassroomErrorCode {
  return (
    typeof value === "string" &&
    CLASSROOM_ERROR_CODES.some((code) => code === value)
  );
}

function toClassroomPeer(value: Record<string, unknown>): ClassroomPeer {
  return {
    id: value.id as string,
    name: value.name as string,
    avatarId: value.avatarId as Profile["avatarId"],
    area: value.area as ClassroomArea,
    x: value.x as number,
    z: value.z as number,
    yaw: value.yaw as number,
  };
}

function isClassroomPeer(value: unknown): value is ClassroomPeer {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    getAvatar(value.avatarId) !== undefined &&
    isPlayerPose(value)
  );
}

export function parsePresenceClientFrame(
  value: unknown,
): PresenceClientFrame | null {
  if (!isRecord(value)) return null;

  if (value.type === "auth") {
    return isNonEmptyString(value.token)
      ? { type: "auth", token: value.token }
      : null;
  }

  if (value.type === "pose" && isPlayerPose(value)) {
    return {
      type: "pose",
      area: value.area,
      x: value.x,
      z: value.z,
      yaw: value.yaw,
    };
  }

  return null;
}

export function parsePresenceServerFrame(
  value: unknown,
): PresenceServerFrame | null {
  if (!isRecord(value)) return null;

  if (value.type === "ready" && isNonEmptyString(value.memberId)) {
    return { type: "ready", memberId: value.memberId };
  }

  if (
    value.type === "peers" &&
    Array.isArray(value.peers) &&
    value.peers.every(isClassroomPeer)
  ) {
    return {
      type: "peers",
      peers: value.peers.map((peer) =>
        toClassroomPeer(peer as Record<string, unknown>),
      ),
    };
  }

  if (value.type === "error" && isClassroomErrorCode(value.code)) {
    return { type: "error", code: value.code };
  }

  return null;
}

export function presenceErrorFrame(
  code: ClassroomErrorCode,
): PresenceErrorFrame {
  return { type: "error", code };
}

export function observePresenceFrame(
  value: unknown,
): PresenceObservationFrame | null {
  const client = parsePresenceClientFrame(value);
  if (client?.type === "auth") return { type: "auth", hasToken: true };
  if (client?.type === "pose") return client;

  return parsePresenceServerFrame(value);
}
