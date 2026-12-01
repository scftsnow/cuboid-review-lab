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

const STUDENT_PAGE =
  "https://scftsnow.github.io/cuboid-review-lab/student/";
const ORIGIN_A = "https://teacher-a.trycloudflare.com";
const ORIGIN_B = "https://teacher-b.trycloudflare.com";
const tempDirs: string[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(tempDirs.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function identity(label: string) {
  const dir = await mkdtemp(join(tmpdir(), `invite-${label}-`));
  tempDirs.push(dir);
  return loadTeacherIdentity(dir);
}
function inviteFor(
  identity: Awaited<ReturnType<typeof identity>>,
  origin = ORIGIN_A,
  expiresAt = Date.now() + 60_000,
): Invite {
  return {
    version: 1,
    origin,
    installationId: identity.installationId,
    publicKey: identity.publicKey,
    runId: "run-current",
    classroomId: encodeBase64Url(new Uint8Array(32).fill(7)),
    inviteCode: encodeBase64Url(new Uint8Array(16).fill(9)),
    expiresAt,
  };
}

async function signedInvite(
  identity: Awaited<ReturnType<typeof identity>>,
  invite: Invite,
) {
  const payload = invitePayloadBytes(invite);
  return createEnvelope(payload, await identity.sign(payload));
}
async function signedProof(
  identity: Awaited<ReturnType<typeof identity>>,
  proof: Proof,
) {
  const payload = proofPayloadBytes(proof);
  return createEnvelope(payload, await identity.sign(payload));
}
async function qrFragment(
  invite: Invite,
  identity: Awaited<ReturnType<typeof identity>>,
) {
  return new URL(buildInviteQrUrl(STUDENT_PAGE, await signedInvite(identity, invite))).hash;
}
function useStudentPage() {
  vi.stubGlobal("location", new URL(STUDENT_PAGE));
}

it("verifies the installed teacher key and a fresh signed proof before opening the target", async () => {
  useStudentPage();
  const issuer = await identity("issuer-a");
  const invite = inviteFor(issuer);
  const fragment = await qrFragment(invite, issuer);
  const nonces = [new Uint8Array(32).fill(1), new Uint8Array(32).fill(2)];
  const sent: RequestInit[] = [];
  const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(init ?? {});
    const nonce = JSON.parse(String(init?.body)).nonce;
    const response = await signedProof(issuer, {
      version: 1,
      origin: invite.origin,
      installationId: invite.installationId,
      runId: invite.runId,
      nonce,
    });
    return new Response(JSON.stringify(response), { status: 200 });
  });

  const first = await prepareStudentConnection(fragment, {
    fetch: fetcher,
    nonce: () => nonces[0],
  });
  const second = await prepareStudentConnection(fragment, {
    fetch: fetcher,
    nonce: () => nonces[1],
  });

  expect(first.httpsOrigin).toBe(ORIGIN_A);
  expect(first.wssUrl).toBe(
    `${ORIGIN_A.replace("https", "wss")}/api/classroom/presence`,
  );
  expect(first).toMatchObject({
    installationId: issuer.installationId,
    runId: invite.runId,
  });
  expect(first).not.toBe(second);
  expect(sent.map((request) => JSON.parse(String(request.body)).nonce)).toEqual([
    encodeBase64Url(nonces[0]),
    encodeBase64Url(nonces[1]),
  ]);
  for (const request of sent) {
    expect(request.credentials).toBe("omit");
    expect(request.redirect).toBe("error");
    expect(JSON.stringify(request)).not.toContain("previous-student-token");
  }
});

it.each([
  ["origin", (invite: Invite) => ({ ...invite, origin: ORIGIN_B })],
  [
    "installation",
    (invite: Invite) => ({
      ...invite,
      installationId: encodeBase64Url(new Uint8Array(32).fill(3)),
    }),
  ],
  ["run", (invite: Invite) => ({ ...invite, runId: "run-other" })],
])("rejects a QR with a changed %s before sending a request", async (_name, change) => {
  useStudentPage();
  const issuer = await identity("tamper-a");
  const invite = inviteFor(issuer);
  const envelope = await signedInvite(issuer, invite);
  envelope.payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(change(invite))));
  const fragment = new URL(buildInviteQrUrl(STUDENT_PAGE, envelope)).hash;
  const fetcher = vi.fn();
  await expect(prepareStudentConnection(fragment, { fetch: fetcher })).rejects.toMatchObject({
    code: "CLASSROOM_UNTRUSTED_TARGET",
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it("rejects an expired invite and a payload whose signature was changed", async () => {
  useStudentPage();
  const issuer = await identity("expired-a");
  const expired = await qrFragment(inviteFor(issuer, ORIGIN_A, Date.now() - 1), issuer);
  const fetcher = vi.fn();
  await expect(prepareStudentConnection(expired, { fetch: fetcher })).rejects.toMatchObject({
    code: "CLASSROOM_INVITE_EXPIRED",
  });

  const envelope = await signedInvite(issuer, inviteFor(issuer));
  envelope.signature = encodeBase64Url(new Uint8Array(64));
  const tampered = new URL(buildInviteQrUrl(STUDENT_PAGE, envelope)).hash;
  await expect(prepareStudentConnection(tampered, { fetch: fetcher })).rejects.toMatchObject({
    code: "CLASSROOM_UNTRUSTED_TARGET",
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([
  ["origin", (proof: Proof) => ({ ...proof, origin: ORIGIN_B })],
  [
    "installation",
    (proof: Proof) => ({
      ...proof,
      installationId: encodeBase64Url(new Uint8Array(32).fill(4)),
    }),
  ],
  ["run", (proof: Proof) => ({ ...proof, runId: "run-other" })],
  ["nonce", (proof: Proof) => ({ ...proof, nonce: encodeBase64Url(new Uint8Array(32).fill(5)) })],
])("rejects signed server proof with a mismatched %s and sends no saved token", async (_name, change) => {
  useStudentPage();
  vi.stubGlobal("localStorage", { getItem: () => "previous-student-token" });
  const issuer = await identity("proof-a");
  const invite = inviteFor(issuer);
  const fragment = await qrFragment(invite, issuer);
  const nonce = new Uint8Array(32).fill(6);
  const fetcher = vi.fn(async () => {
    const proof = change({
      version: 1 as const,
      origin: invite.origin,
      installationId: invite.installationId,
      runId: invite.runId,
      nonce: encodeBase64Url(nonce),
    });
    return new Response(JSON.stringify(await signedProof(issuer, proof)), { status: 200 });
  });

  await expect(
    prepareStudentConnection(fragment, { fetch: fetcher, nonce: () => nonce }),
  ).rejects.toMatchObject({ code: "CLASSROOM_UNTRUSTED_TARGET" });
  const request = fetcher.mock.calls[0][1] as RequestInit;
  expect(request.credentials).toBe("omit");
  expect(JSON.stringify(request)).not.toContain("previous-student-token");
});

it("rejects an unsigned or wrong-installation server response", async () => {
  useStudentPage();
  const issuerA = await identity("issuer-a");
  const issuerB = await identity("issuer-b");
  const invite = inviteFor(issuerA);
  const fragment = await qrFragment(invite, issuerA);
  const nonce = new Uint8Array(32).fill(8);
  const proof = {
    version: 1 as const,
    origin: invite.origin,
    installationId: invite.installationId,
    runId: invite.runId,
    nonce: encodeBase64Url(nonce),
  };
  const wrongSigner = vi.fn(async () =>
    new Response(JSON.stringify(await signedProof(issuerB, proof)), { status: 200 }),
  );
  await expect(
    prepareStudentConnection(fragment, { fetch: wrongSigner, nonce: () => nonce }),
  ).rejects.toMatchObject({ code: "CLASSROOM_UNTRUSTED_TARGET" });

  const unsigned = vi.fn(
    async () =>
      new Response(JSON.stringify({ payload: "", signature: "" }), {
        status: 200,
      }),
  );
  await expect(
    prepareStudentConnection(fragment, { fetch: unsigned, nonce: () => nonce }),
  ).rejects.toMatchObject({ code: "CLASSROOM_UNTRUSTED_TARGET" });
  expect(wrongSigner).toHaveBeenCalledTimes(1);
  expect(unsigned).toHaveBeenCalledTimes(1);
});

it("refuses a redirected proof endpoint", async () => {
  useStudentPage();
  const issuer = await identity("redirect-a");
  const fragment = await qrFragment(inviteFor(issuer), issuer);
  const fetcher = vi.fn(async () =>
    ({ ok: true, redirected: true, url: `${ORIGIN_B}/api/classroom/proof` }) as Response,
  );
  await expect(prepareStudentConnection(fragment, { fetch: fetcher })).rejects.toMatchObject({
    code: "CLASSROOM_UNTRUSTED_TARGET",
  });
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    credentials: "omit",
    redirect: "error",
  });
});
