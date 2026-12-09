import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import {
  buildInviteQrUrl,
  createEnvelope,
  invitePayloadBytes,
  joinClassroomUrl,
  proofPayloadBytes,
  type Envelope,
  type Invite,
  type Proof,
} from "../classroomInviteContract.js";
import { classroomError } from "./classroomErrors.js";
import { shortInvitePath } from "./studentInviteRedirect.js";

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;

type Run = { runId: string; origin: string; state: "candidate" | "ready" };
type Identity = {
  installationId: string;
  publicKey: Invite["publicKey"];
  sign(bytes: Uint8Array): Promise<Uint8Array>;
};
type Directory = {
  readActiveRoomForTeacher(
    token: unknown,
  ): { roomKey: string; classroomId: string; className: string } | undefined;
  readActiveRoom(
    roomKey: string,
    classroomId: string,
  ): { roomKey: string; classroomId: string; className: string } | undefined;
};
type InviteRecord = {
  roomKey: string;
  classroomId: string;
  runId: string;
  expiresAt: number;
  studentUrl: string;
};
type IssuedInvite = {
  runId: string;
  roomKey: string;
  classroomId: string;
  expiresAt: number;
  response: {
    state: "ready";
    studentUrl: string;
    qrDataUrl: string;
    expiresAt: number;
  };
};

function isFreshNonce(nonce: string) {
  if (!/^[A-Za-z0-9_-]{22,}$/.test(nonce)) return false;
  const bytes = Buffer.from(nonce, "base64url");
  return bytes.length >= 16 && bytes.toString("base64url") === nonce;
}

async function signedEnvelope(
  identity: Identity,
  payload: Invite | Proof,
  encode: (value: Invite | Proof) => Uint8Array,
): Promise<Envelope> {
  const bytes = encode(payload);
  return createEnvelope(bytes, await identity.sign(bytes));
}

export function createClassroomShare({
  directory,
  identity,
  studentPageUrl,
  now = Date.now,
}: {
  directory: Directory;
  identity: Identity;
  studentPageUrl: string;
  now?: () => number;
}) {
  let run: Run | null = null;
  const invites = new Map<string, InviteRecord>();
  let lastInvite: IssuedInvite | null = null;

  function setRun(next: Run | null) {
    if (
      !next ||
      !run ||
      next.runId !== run.runId ||
      next.origin !== run.origin
    ) {
      invites.clear();
      lastInvite = null;
    }
    run = next;
  }

  function isCurrentTeacherRoom(
    token: unknown,
    expected: { roomKey: string; classroomId: string },
  ) {
    const active = directory.readActiveRoomForTeacher(token);
    return (
      active?.roomKey === expected.roomKey &&
      active.classroomId === expected.classroomId
    );
  }

  async function issue(teacherToken: unknown) {
    if (!run)
      return { state: "unavailable" as const, code: "TUNNEL_NOT_READY" };
    if (run.state !== "ready") return { state: "starting" as const };
    const currentRun = run;

    const active = directory.readActiveRoomForTeacher(teacherToken);
    if (!active)
      return {
        state: "unavailable" as const,
        code: "CLASSROOM_FORBIDDEN",
      };

    if (
      lastInvite &&
      lastInvite.runId === currentRun.runId &&
      lastInvite.roomKey === active.roomKey &&
      lastInvite.classroomId === active.classroomId &&
      lastInvite.expiresAt > now() + 60_000
    )
      return lastInvite.response;

    const inviteCode = randomBytes(24).toString("base64url");
    const expiresAt = now() + INVITE_LIFETIME_MS;
    const payload: Invite = {
      version: 1,
      origin: currentRun.origin,
      installationId: identity.installationId,
      publicKey: identity.publicKey,
      runId: currentRun.runId,
      classroomId: active.classroomId,
      inviteCode,
      expiresAt,
    };
    const envelope = await signedEnvelope(identity, payload, (value) =>
      invitePayloadBytes(value as Invite),
    );
    if (run !== currentRun || run.state !== "ready")
      return {
        state: "unavailable" as const,
        code: "TUNNEL_NOT_READY",
      };
    if (!isCurrentTeacherRoom(teacherToken, active))
      return {
        state: "unavailable" as const,
        code: "CLASSROOM_FORBIDDEN",
      };
    const studentUrl = buildInviteQrUrl(studentPageUrl, envelope);
    const shortUrl = joinClassroomUrl(
      currentRun.origin,
      shortInvitePath + inviteCode,
    );
    const qrDataUrl = await QRCode.toDataURL(shortUrl);
    if (run !== currentRun || run.state !== "ready")
      return {
        state: "unavailable" as const,
        code: "TUNNEL_NOT_READY",
      };
    if (!isCurrentTeacherRoom(teacherToken, active))
      return {
        state: "unavailable" as const,
        code: "CLASSROOM_FORBIDDEN",
      };
    invites.set(inviteCode, {
      roomKey: active.roomKey,
      classroomId: active.classroomId,
      runId: currentRun.runId,
      expiresAt,
      studentUrl,
    });
    const response = {
      state: "ready" as const,
      studentUrl,
      qrDataUrl,
      expiresAt,
    };
    lastInvite = {
      runId: currentRun.runId,
      roomKey: active.roomKey,
      classroomId: active.classroomId,
      expiresAt,
      response,
    };
    return response;
  }

  async function probe(nonce: string) {
    if (!run) throw classroomError("TUNNEL_NOT_READY");
    if (!isFreshNonce(nonce))
      throw classroomError("CLASSROOM_UNTRUSTED_TARGET");
    const currentRun = run;
    const payload: Proof = {
      version: 1,
      origin: currentRun.origin,
      installationId: identity.installationId,
      runId: currentRun.runId,
      nonce,
    };
    const envelope = await signedEnvelope(identity, payload, (value) =>
      proofPayloadBytes(value as Proof),
    );
    if (run !== currentRun) throw classroomError("TUNNEL_NOT_READY");
    return envelope;
  }

  function requireInvite(inviteCode: string) {
    const invite = invites.get(inviteCode);
    if (!invite) throw classroomError("CLASSROOM_FORBIDDEN");
    if (
      !run ||
      run.state !== "ready" ||
      run.runId !== invite.runId ||
      invite.expiresAt <= now()
    )
      throw classroomError("CLASSROOM_INVITE_EXPIRED");
    const active = directory.readActiveRoom(invite.roomKey, invite.classroomId);
    if (!active) throw classroomError("CLASSROOM_FORBIDDEN");
    return active;
  }

  function resolveStudentInvite(code: string) {
    try {
      requireInvite(code);
      return invites.get(code)?.studentUrl;
    } catch {
      return undefined;
    }
  }

  return { setRun, issue, probe, requireInvite, resolveStudentInvite };
}
