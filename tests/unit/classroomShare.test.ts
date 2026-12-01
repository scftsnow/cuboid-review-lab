import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { classroomError } from "../../src/classroom/server/classroomErrors";
import { createClassroomRoutes } from "../../src/classroom/server/classroomRoutes";
import { createClassroomShare } from "../../src/classroom/server/classroomShare";
const origin = "https://scftsnow.github.io";
const studentPage = `${origin}/cuboid-review-lab/student/`;
const tunnelOrigin = "https://room.trycloudflare.com";
const roomId = (key: string) =>
  createHash("sha256")
    .update(JSON.stringify([key, 1]))
    .digest("base64url");
function fixture() {
  let now = 1_000_000;
  const rooms = new Map([
    [
      "teacher-a",
      { roomKey: "room-a", classroomId: roomId("room-a"), className: "A" },
    ],
    [
      "teacher-b",
      { roomKey: "room-b", classroomId: roomId("room-b"), className: "B" },
    ],
  ]);
  const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = keys.publicKey.export({ format: "jwk" });
  const installationId = createHash("sha256")
    .update(JSON.stringify({ crv: "P-256", kty: "EC", x: jwk.x, y: jwk.y }))
    .digest("base64url");
  const directory = {
    readActiveRoomForTeacher: (token: unknown) =>
      typeof token === "string" ? rooms.get(token) : undefined,
    readActiveRoom: (key: string, id: string) =>
      [...rooms.values()].find(
        (room) => room.roomKey === key && room.classroomId === id,
      ),
    join: vi.fn(({ roomKey, name }: { roomKey: string; name: string }) => ({
      id: "student-a",
      token: "stored-student-token",
      className: roomKey === "room-a" ? "A" : "B",
      memberId: "student-a",
      name,
      role: "student",
    })),
    resume: vi.fn(
      (key: string, _id: string, token: string, memberId: string) => ({
        id: memberId,
        token,
        className: key === "room-a" ? "A" : "B",
        role: "student",
        profile: { name: "Learner", avatarId: "avatar-a" },
      }),
    ),
  };
  const share = createClassroomShare({
    directory,
    identity: {
      installationId,
      publicKey: { kty: "EC", crv: "P-256", x: jwk.x!, y: jwk.y! },
      sign: async (bytes) =>
        sign(null, bytes, { key: keys.privateKey, dsaEncoding: "ieee-p1363" }),
    },
    studentPageUrl: studentPage,
    now: () => now,
  });
  return {
    directory,
    publicKey: keys.publicKey,
    share,
    advance: (ms: number) => (now += ms),
  };
}
function ready(share: ReturnType<typeof fixture>["share"], runId = "run-1") {
  share.setRun({ runId, origin: tunnelOrigin, state: "ready" });
}
function inviteCodeOf(url: string) {
  const qr = JSON.parse(
    Buffer.from(new URL(url).hash.slice(8), "base64url").toString(),
  ) as { payload: string };
  return (
    JSON.parse(Buffer.from(qr.payload, "base64url").toString()) as {
      inviteCode: string;
    }
  ).inviteCode;
}
async function request(
  dependencies: ReturnType<typeof fixture>,
  path: string,
  body: Record<string, unknown>,
  requestOrigin = origin,
) {
  const handler = createClassroomRoutes({
    directory: dependencies.directory as never,
    share: dependencies.share,
    mode: "public",
  });
  const incoming = Object.assign(Readable.from([JSON.stringify(body)]), {
    url: `/api/classroom/${path}`,
    method: "POST",
    headers: { origin: requestOrigin },
  });
  return new Promise<{ status: number; body: unknown }>((resolve) => {
    const response = {
      status: 0,
      setHeader() {},
      writeHead(status: number) {
        this.status = status;
      },
      end(value?: string) {
        resolve({
          status: this.status,
          body: value ? JSON.parse(value) : null,
        });
      },
    };
    handler(
      incoming as IncomingMessage,
      response as unknown as ServerResponse,
      () => {
        throw new Error("unexpected route fallthrough");
      },
    );
  });
}

async function statusOf(...args: Parameters<typeof request>) {
  return (await request(...args)).status;
}

describe("classroom sharing", () => {
  it("signs a ready-run QR, expires it after 15 minutes, and refuses the previous run", async () => {
    const { publicKey, share, advance } = fixture();
    expect(await share.issue("teacher-a")).toMatchObject({
      code: "TUNNEL_NOT_READY",
    });
    share.setRun({ runId: "run-1", origin: tunnelOrigin, state: "candidate" });
    expect(await share.issue("teacher-a")).toEqual({ state: "starting" });
    ready(share);
    expect(await share.issue("student-token")).toMatchObject({
      code: "CLASSROOM_FORBIDDEN",
    });
    const first = await share.issue("teacher-a");
    if (first.state !== "ready") throw new Error("invite setup failed");
    expect(first.expiresAt).toBe(1_900_000);
    const qr = new URL(first.studentUrl);
    expect(`${qr.origin}${qr.pathname}`).toBe(studentPage);
    const envelope = JSON.parse(
      Buffer.from(qr.hash.slice(8), "base64url").toString(),
    ) as { payload: string; signature: string };
    const bytes = Buffer.from(envelope.payload, "base64url");
    expect(
      verify(
        null,
        bytes,
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(envelope.signature, "base64url"),
      ),
    ).toBe(true);
    ready(share, "run-2");
    expect(() => share.requireInvite(inviteCodeOf(first.studentUrl))).toThrow();
    const second = await share.issue("teacher-a");
    if (second.state !== "ready")
      throw new Error("new-run invite setup failed");
    advance(900_000);
    expect(() =>
      share.requireInvite(inviteCodeOf(second.studentUrl)),
    ).toThrow();
  });
  it("isolates old-room join and resume through each classroom's invite", async () => {
    const dependencies = fixture();
    ready(dependencies.share);
    dependencies.advance(30 * 24 * 60 * 60 * 1000);
    const a = await dependencies.share.issue("teacher-a");
    const b = await dependencies.share.issue("teacher-b");
    if (a.state !== "ready" || b.state !== "ready")
      throw new Error("invite setup failed");
    const codeA = inviteCodeOf(a.studentUrl);
    const learner = {
      inviteCode: codeA,
      name: "Learner",
      avatarId: "avatar-a",
    };
    expect(await statusOf(dependencies, "join", learner)).toBe(200);
    expect(dependencies.directory.join).toHaveBeenCalledWith({
      name: "Learner",
      avatarId: "avatar-a",
      roomKey: "room-a",
    });
    expect(
      await statusOf(dependencies, "join", { ...learner, token: "old-token" }),
    ).toBe(401);
    expect(dependencies.directory.join).toHaveBeenCalledTimes(1);
    expect(
      await statusOf(dependencies, "resume", {
        inviteCode: codeA,
        token: "stored-student-token",
        memberId: "student-a",
      }),
    ).toBe(200);
    expect(dependencies.directory.resume).toHaveBeenCalledWith(
      "room-a",
      expect.any(String),
      "stored-student-token",
      "student-a",
    );
    const activeB = dependencies.share.requireInvite(
      inviteCodeOf(b.studentUrl),
    );
    expect(activeB.roomKey).toBe("room-b");
  });
  it("classifies auth errors and sanitizes unexpected adapter failures", async () => {
    const dependencies = fixture();
    ready(dependencies.share);
    const invite = await dependencies.share.issue("teacher-a");
    if (invite.state !== "ready") throw new Error("invite setup failed");
    const input = {
      inviteCode: inviteCodeOf(invite.studentUrl),
      name: "Learner",
      avatarId: "avatar-a",
    };
    expect(
      await request(dependencies, "join", input, "https://evil.example"),
    ).toMatchObject({
      status: 403,
      body: { code: "CLASSROOM_UNTRUSTED_TARGET" },
    });
    dependencies.directory.join.mockImplementationOnce(() => {
      throw classroomError("CLASSROOM_FORBIDDEN");
    });
    expect((await request(dependencies, "join", input)).body).toMatchObject({
      code: "CLASSROOM_FORBIDDEN",
    });
    dependencies.directory.join.mockImplementationOnce(() => {
      throw classroomError("CLASSROOM_WRONG_ROLE");
    });
    expect(await request(dependencies, "join", input)).toMatchObject({
      status: 403,
      body: { code: "CLASSROOM_WRONG_ROLE" },
    });
    dependencies.directory.join.mockImplementationOnce(() => {
      throw new Error("secret token must not be echoed");
    });
    const internal = await request(dependencies, "join", input);
    expect(internal.status).toBe(500);
    expect(internal.body).toMatchObject({ message: expect.any(String) });
    expect(JSON.stringify(internal.body)).not.toContain("secret token");
  });
});
