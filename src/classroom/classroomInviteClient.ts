import {
  assertInviteNotExpired,
  assertProofMatchesInvite,
  installationIdBytes,
  joinClassroomUrl,
  parseInviteEnvelope,
  parseInviteQrUrl,
  parseProofEnvelope,
  type Invite,
} from "./classroomInviteContract";

export type VerifiedStudentConnection = Readonly<{
  httpsBase: string;
  wssUrl: string;
  installationId: string;
  classroomId: string;
  runId: string;
  inviteCode: string;
  expiresAt: number;
}>;

export class StudentConnectionError extends Error {
  constructor(
    readonly code:
      | "CLASSROOM_UNTRUSTED_TARGET"
      | "CLASSROOM_INVITE_EXPIRED"
      | "CLASSROOM_TRANSPORT_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "StudentConnectionError";
  }
}

type PrepareOptions = {
  fetch?: typeof globalThis.fetch;
  nonce?: () => Uint8Array;
};

const PROOF_PATH = "/api/classroom/proof";
const PRESENCE_PATH = "/api/classroom/presence";
const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function bufferSource(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let result = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    result += BASE64URL[a >> 2] + BASE64URL[((a & 3) << 4) | (b >> 4)];
    if (index + 1 < bytes.length)
      result += BASE64URL[((b & 15) << 2) | (c >> 6)];
    if (index + 2 < bytes.length) result += BASE64URL[c & 63];
  }
  return result;
}

function createNonce(): Uint8Array {
  const value = new Uint8Array(32);
  globalThis.crypto.getRandomValues(value);
  return value;
}

async function verifySignature(
  invite: Invite,
  payload: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  const key = await globalThis.crypto.subtle.importKey(
    "jwk",
    { ...invite.publicKey, ext: true, key_ops: ["verify"], alg: "ES256" },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  return globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    bufferSource(signature),
    bufferSource(payload),
  );
}

function targetFromInvite(invite: Invite): VerifiedStudentConnection {
  const target = {
    httpsBase: invite.origin,
    wssUrl: joinClassroomUrl(
      invite.origin.replace(/^https:/, "wss:"),
      PRESENCE_PATH,
    ),
    installationId: invite.installationId,
    classroomId: invite.classroomId,
    runId: invite.runId,
    inviteCode: invite.inviteCode,
    expiresAt: invite.expiresAt,
  };
  return Object.freeze(target);
}

export async function prepareStudentConnection(
  fragment: string,
  options: PrepareOptions = {},
): Promise<VerifiedStudentConnection> {
  const pageUrl = `${globalThis.location.origin}${globalThis.location.pathname}${globalThis.location.search}${fragment}`;
  let qr: ReturnType<typeof parseInviteQrUrl>;
  try {
    qr = parseInviteQrUrl(pageUrl);
  } catch (cause) {
    if (cause instanceof Error && "code" in cause) throw cause;
    throw new StudentConnectionError(
      "CLASSROOM_UNTRUSTED_TARGET",
      "초대 QR을 확인할 수 없어요.",
    );
  }

  let invite: Invite;
  try {
    invite = parseInviteEnvelope({
      payload: qr.envelope.payload,
      signature: qr.envelope.signature,
    }).invite;
    assertInviteNotExpired(invite);
    const fingerprint = encodeBase64Url(
      new Uint8Array(
        await globalThis.crypto.subtle.digest(
          "SHA-256",
          bufferSource(installationIdBytes(invite.publicKey)),
        ),
      ),
    );
    if (
      fingerprint !== invite.installationId ||
      !(await verifySignature(
        invite,
        qr.envelope.payloadBytes,
        qr.envelope.signatureBytes,
      ))
    ) {
      throw new StudentConnectionError(
        "CLASSROOM_UNTRUSTED_TARGET",
        "초대 QR의 서명을 확인할 수 없어요.",
      );
    }
  } catch (cause) {
    if (cause instanceof StudentConnectionError) throw cause;
    if (cause instanceof Error && "code" in cause) throw cause;
    throw new StudentConnectionError(
      "CLASSROOM_UNTRUSTED_TARGET",
      "초대 QR을 확인할 수 없어요.",
    );
  }

  const nonceBytes = (options.nonce ?? createNonce)();
  if (nonceBytes.length < 16) {
    throw new StudentConnectionError(
      "CLASSROOM_UNTRUSTED_TARGET",
      "확인 난수를 만들 수 없어요.",
    );
  }
  const nonce = encodeBase64Url(nonceBytes);
  const fetcher = options.fetch ?? globalThis.fetch;
  const proofUrl = joinClassroomUrl(invite.origin, PROOF_PATH);
  let response: Response;
  try {
    response = await fetcher(proofUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nonce }),
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
  } catch {
    throw new StudentConnectionError(
      "CLASSROOM_TRANSPORT_FAILED",
      "교사 PC의 연결을 확인할 수 없어요.",
    );
  }
  if (
    !response.ok ||
    response.redirected ||
    (response.url !== "" && response.url !== proofUrl)
  ) {
    throw new StudentConnectionError(
      response.redirected || (response.url !== "" && response.url !== proofUrl)
        ? "CLASSROOM_UNTRUSTED_TARGET"
        : "CLASSROOM_TRANSPORT_FAILED",
      "교사 PC의 서명 확인에 실패했어요.",
    );
  }

  try {
    const signed = parseProofEnvelope(await response.json());
    if (
      !(await verifySignature(
        invite,
        signed.payloadBytes,
        signed.signatureBytes,
      ))
    ) {
      throw new StudentConnectionError(
        "CLASSROOM_UNTRUSTED_TARGET",
        "교사 PC의 서명을 확인할 수 없어요.",
      );
    }
    assertProofMatchesInvite(signed.proof, invite, nonce);
  } catch (cause) {
    if (cause instanceof StudentConnectionError) throw cause;
    if (cause instanceof Error && "code" in cause) throw cause;
    throw new StudentConnectionError(
      "CLASSROOM_UNTRUSTED_TARGET",
      "교사 PC의 서명 응답을 확인할 수 없어요.",
    );
  }

  return targetFromInvite(invite);
}
