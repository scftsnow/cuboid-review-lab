import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  buildInviteQrUrl,
  createEnvelope,
  encodeBase64Url,
  invitePayloadBytes,
  proofPayloadBytes,
  type Invite,
  type Proof,
} from "../../src/classroom/classroomInviteContract";
import { prepareStudentConnection } from "../../src/classroom/classroomInviteClient";
import { loadTeacherIdentity } from "../../src/teacherHost/teacherIdentity";

const STUDENT_PAGE = "https://scftsnow.github.io/cuboid-review-lab/student/";
const BASE = "https://relay.example.test/t/run-current";
const tempDirs: string[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(
    tempDirs
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function identity() {
  const dir = await mkdtemp(join(tmpdir(), "invite-relay-"));
  tempDirs.push(dir);
  return loadTeacherIdentity(dir);
}

type TeacherIdentity = Awaited<ReturnType<typeof identity>>;

function inviteFor(origin: string): Invite {
  return {
    version: 1,
    origin,
    installationId: "",
    publicKey: { kty: "EC", crv: "P-256", x: "", y: "" },
    runId: "run-current",
    classroomId: encodeBase64Url(new Uint8Array(32).fill(7)),
    inviteCode: encodeBase64Url(new Uint8Array(16).fill(9)),
    expiresAt: Date.now() + 60_000,
  };
}

async function signed(issuer: TeacherIdentity, payload: Invite | Proof) {
  const bytes =
    "inviteCode" in payload
      ? invitePayloadBytes(payload)
      : proofPayloadBytes(payload);
  return createEnvelope(bytes, await issuer.sign(bytes));
}

async function fragmentFor(issuer: TeacherIdentity, invite: Invite) {
  return new URL(buildInviteQrUrl(STUDENT_PAGE, await signed(issuer, invite)))
    .hash;
}

it("keeps the relay base path for proof requests and the presence socket", async () => {
  vi.stubGlobal("location", new URL(STUDENT_PAGE));
  const issuer = await identity();
  const invite: Invite = {
    ...inviteFor(BASE),
    installationId: issuer.installationId,
    publicKey: issuer.publicKey,
  };
  const fragment = await fragmentFor(issuer, invite);
  const requested: string[] = [];
  const fetcher = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      requested.push(String(input));
      const nonce = JSON.parse(String(init?.body)).nonce;
      const proof = {
        version: 1 as const,
        origin: invite.origin,
        installationId: invite.installationId,
        runId: invite.runId,
        nonce,
      };
      const envelope = await signed(issuer, proof);
      return new Response(JSON.stringify(envelope), { status: 200 });
    },
  );
  const target = await prepareStudentConnection(fragment, {
    fetch: fetcher as typeof fetch,
    nonce: () => new Uint8Array(32).fill(3),
  });
  expect(target.httpsBase).toBe(BASE);
  expect(target.wssUrl).toBe(
    `${BASE.replace("https", "wss")}/api/classroom/presence`,
  );
  expect(requested).toEqual([`${BASE}/api/classroom/proof`]);
});

it("rejects a relay base with a trailing slash", async () => {
  vi.stubGlobal("location", new URL(STUDENT_PAGE));
  const issuer = await identity();
  const invite: Invite = {
    ...inviteFor(BASE),
    installationId: issuer.installationId,
    publicKey: issuer.publicKey,
  };
  const envelope = await signed(issuer, invite);
  envelope.payload = encodeBase64Url(
    new TextEncoder().encode(JSON.stringify({ ...invite, origin: `${BASE}/` })),
  );
  const fragment = new URL(buildInviteQrUrl(STUDENT_PAGE, envelope)).hash;
  await expect(
    prepareStudentConnection(fragment, { fetch: vi.fn() as typeof fetch }),
  ).rejects.toMatchObject({ code: "CLASSROOM_UNTRUSTED_TARGET" });
});
