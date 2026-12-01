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
const ORIGIN_A = "https://teacher-a.trycloudflare.com";
const ORIGIN_B = "https://teacher-b.trycloudflare.com";
const tempDirs: string[] = [];
type TeacherIdentity = Awaited<ReturnType<typeof loadTeacherIdentity>>;
type ProofFetch = typeof fetch;
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(
    tempDirs
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});
async function identity(label: string) {
  const dir = await mkdtemp(join(tmpdir(), `invite-${label}-`));
  tempDirs.push(dir);
  return loadTeacherIdentity(dir);
}
function inviteFor(
  identity: TeacherIdentity,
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
async function signedInvite(identity: TeacherIdentity, invite: Invite) {
  const payload = invitePayloadBytes(invite);
  return createEnvelope(payload, await identity.sign(payload));
}
async function signedProof(identity: TeacherIdentity, proof: Proof) {
  const payload = proofPayloadBytes(proof);
  return createEnvelope(payload, await identity.sign(payload));
}
async function qrFragment(invite: Invite, identity: TeacherIdentity) {
  return new URL(
    buildInviteQrUrl(STUDENT_PAGE, await signedInvite(identity, invite)),
  ).hash;
}
function useStudentPage() {
  vi.stubGlobal("location", new URL(STUDENT_PAGE));
}
function expectCode(result: Promise<unknown>, code: string) {
  return expect(result).rejects.toMatchObject({ code });
}
it("verifies the installed teacher key and a fresh signed proof before opening the target", async () => {
  useStudentPage();
  const issuer = await identity("issuer-a");
  const invite = inviteFor(issuer);
  const fragment = await qrFragment(invite, issuer);
  const nonces = [new Uint8Array(32).fill(1), new Uint8Array(32).fill(2)];
  const sent: RequestInit[] = [];
  const fetcher = vi.fn<ProofFetch>(async (_input, init) => {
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
  expect(sent.map((request) => JSON.parse(String(request.body)).nonce)).toEqual(
    [encodeBase64Url(nonces[0]), encodeBase64Url(nonces[1])],
  );
  for (const request of sent) {
    expect(request.credentials).toBe("omit");
    expect(request.redirect).toBe("error");
    expect(JSON.stringify(request)).not.toContain("previous-student-token");
  }
});
it("rejects a QR with changed origin, installation, or run before sending", async () => {
  useStudentPage();
  const issuer = await identity("tamper-a"),
    invite = inviteFor(issuer);
  const changes = [
    { ...invite, origin: ORIGIN_B },
    { ...invite, installationId: encodeBase64Url(new Uint8Array(32).fill(3)) },
    { ...invite, runId: "run-other" },
  ];
  for (const changed of changes) {
    const envelope = await signedInvite(issuer, invite);
    envelope.payload = encodeBase64Url(
      new TextEncoder().encode(JSON.stringify(changed)),
    );
    const fragment = new URL(buildInviteQrUrl(STUDENT_PAGE, envelope)).hash;
    const fetcher = vi.fn();
    await expectCode(
      prepareStudentConnection(fragment, { fetch: fetcher }),
      "CLASSROOM_UNTRUSTED_TARGET",
    );
    expect(fetcher).not.toHaveBeenCalled();
  }
});
it("rejects an expired invite and a payload whose signature was changed", async () => {
  useStudentPage();
  const issuer = await identity("expired-a");
  const expired = await qrFragment(
    inviteFor(issuer, ORIGIN_A, Date.now() - 1),
    issuer,
  );
  const fetcher = vi.fn();
  await expectCode(
    prepareStudentConnection(expired, { fetch: fetcher }),
    "CLASSROOM_INVITE_EXPIRED",
  );
  const envelope = await signedInvite(issuer, inviteFor(issuer));
  envelope.signature = encodeBase64Url(new Uint8Array(64));
  const tampered = new URL(buildInviteQrUrl(STUDENT_PAGE, envelope)).hash;
  await expectCode(
    prepareStudentConnection(tampered, { fetch: fetcher }),
    "CLASSROOM_UNTRUSTED_TARGET",
  );
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects signed proof with changed origin, installation, run, or nonce without sending a saved token", async () => {
  useStudentPage();
  vi.stubGlobal("localStorage", { getItem: () => "previous-student-token" });
  const issuer = await identity("proof-a"),
    invite = inviteFor(issuer);
  const fragment = await qrFragment(invite, issuer),
    nonce = new Uint8Array(32).fill(6);
  const proof: Proof = {
    version: 1,
    origin: invite.origin,
    installationId: invite.installationId,
    runId: invite.runId,
    nonce: encodeBase64Url(nonce),
  };
  const changes = [
    { ...proof, origin: ORIGIN_B },
    { ...proof, installationId: encodeBase64Url(new Uint8Array(32).fill(4)) },
    { ...proof, runId: "run-other" },
    { ...proof, nonce: encodeBase64Url(new Uint8Array(32).fill(5)) },
  ];
  for (const changed of changes) {
    const fetcher = vi.fn<ProofFetch>(
      async () =>
        new Response(JSON.stringify(await signedProof(issuer, changed)), {
          status: 200,
        }),
    );
    await expectCode(
      prepareStudentConnection(fragment, {
        fetch: fetcher,
        nonce: () => nonce,
      }),
      "CLASSROOM_UNTRUSTED_TARGET",
    );
    const request = fetcher.mock.calls[0][1] as RequestInit;
    expect(request.credentials).toBe("omit");
    expect(JSON.stringify(request)).not.toContain("previous-student-token");
  }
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
  const responses = [
    await signedProof(issuerB, proof),
    { payload: "", signature: "" },
  ];
  for (const response of responses) {
    const fetcher = vi.fn<ProofFetch>(
      async () => new Response(JSON.stringify(response), { status: 200 }),
    );
    await expectCode(
      prepareStudentConnection(fragment, {
        fetch: fetcher,
        nonce: () => nonce,
      }),
      "CLASSROOM_UNTRUSTED_TARGET",
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  }
});
it("refuses a redirected proof endpoint", async () => {
  useStudentPage();
  const issuer = await identity("redirect-a");
  const fragment = await qrFragment(inviteFor(issuer), issuer);
  const fetcher = vi.fn<ProofFetch>(
    async () =>
      ({
        ok: true,
        redirected: true,
        url: `${ORIGIN_B}/api/classroom/proof`,
      }) as Response,
  );
  await expectCode(
    prepareStudentConnection(fragment, { fetch: fetcher }),
    "CLASSROOM_UNTRUSTED_TARGET",
  );
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    credentials: "omit",
    redirect: "error",
  });
});
