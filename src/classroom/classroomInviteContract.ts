const VERSION = 1;
const STUDENT = "https://scftsnow.github.io/cuboid-review-lab/student/";
const BASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_BYTES = 8192;
export const ES256_SIGNATURE_BYTES = 64;
export const INSTALLATION_ID_DIGEST = "SHA-256";
// prettier-ignore
const INVITE_FIELDS = ["version", "origin", "installationId", "publicKey", "runId", "classroomId", "inviteCode", "expiresAt"];
const PROOF_FIELDS = ["version", "origin", "installationId", "runId", "nonce"];
const KEY_FIELDS = ["kty", "crv", "x", "y"];
const INSTALLATION_ID_FIELDS = ["crv", "kty", "x", "y"];

type Obj = Record<string, unknown>;
export type Key = { kty: "EC"; crv: "P-256"; x: string; y: string };
// prettier-ignore
export type Invite = {
  version: 1; origin: string; installationId: string; publicKey: Key;
  runId: string; classroomId: string; inviteCode: string; expiresAt: number;
};
// prettier-ignore
export type Proof = { version: 1; origin: string; installationId: string; runId: string; nonce: string };
export type Envelope = { payload: string; signature: string };
// prettier-ignore
export type DecodedEnvelope = Envelope & { payloadBytes: Uint8Array; signatureBytes: Uint8Array };

export class InviteContractError extends Error {
  code: "CLASSROOM_UNTRUSTED_TARGET" | "CLASSROOM_INVITE_EXPIRED";
  constructor(code: InviteContractError["code"], message: string) {
    super(message);
    this.name = "InviteContractError";
    this.code = code;
  }
}
// prettier-ignore
function fail(code: InviteContractError["code"], message: string): never { throw new InviteContractError(code, message); }

// prettier-ignore
export function encodeBase64Url(bytes: Uint8Array): string {
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    result += BASE[a >> 2] + BASE[((a & 3) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) result += BASE[((b & 15) << 2) | (c >> 6)];
    if (i + 2 < bytes.length) result += BASE[c & 63];
  }
  return result;
}
// prettier-ignore
export function decodeBase64Url(value: string, min = 1, max = MAX_BYTES): Uint8Array {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid base64url value");
  const output: number[] = [];
  for (let i = 0; i < value.length; i += 4) {
    const chunk = [...value.slice(i, i + 4)].map((character) => BASE.indexOf(character));
    output.push((chunk[0] << 2) | (chunk[1] >> 4));
    if (chunk.length > 2) output.push(((chunk[1] & 15) << 4) | (chunk[2] >> 2));
    if (chunk.length > 3) output.push(((chunk[2] & 3) << 6) | chunk[3]);
  }
  if (output.length < min || output.length > max) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid value length");
  const decoded = Uint8Array.from(output);
  if (encodeBase64Url(decoded) !== value) fail("CLASSROOM_UNTRUSTED_TARGET", "Non-canonical base64url value");
  return decoded;
}

function canonical(value: Obj, fields: readonly string[]): Uint8Array {
  const ordered: Obj = {};
  for (const field of fields) ordered[field] = value[field];
  return encoder.encode(JSON.stringify(ordered));
}
// prettier-ignore
function readJson(bytes: Uint8Array): unknown {
  try { return JSON.parse(decoder.decode(bytes)); }
  catch { return fail("CLASSROOM_UNTRUSTED_TARGET", "Malformed invite JSON"); }
}
// prettier-ignore
function obj(value: unknown, fields: readonly string[]): Obj {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail("CLASSROOM_UNTRUSTED_TARGET", "Malformed invite object");
  const record = value as Obj;
  if (Object.keys(record).length !== fields.length || fields.some((field) => !Object.hasOwn(record, field))) fail("CLASSROOM_UNTRUSTED_TARGET", "Unexpected invite fields");
  return record;
}
// prettier-ignore
function str(record: Obj, field: string): string {
  const value = record[field];
  if (typeof value !== "string" || value.length === 0) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid " + field);
  return value;
}
// prettier-ignore
function int(record: Obj, field: string): number {
  const value = record[field];
  if (typeof value !== "number" || !Number.isSafeInteger(value)) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid " + field);
  return value;
}
function fixed(record: Obj, field: string, length: number): string {
  const value = str(record, field);
  decodeBase64Url(value, length, length);
  return value;
}
// prettier-ignore
function url(value: string): URL {
  try { return new URL(value); }
  catch { return fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid URL"); }
}
// prettier-ignore
function https(value: string): string {
  const parsed = url(value), path = parsed.pathname.replace(/\/+$/, "");
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash || value !== parsed.origin + path) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid HTTPS origin");
  return parsed.origin + path;
}

export function joinClassroomUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

// prettier-ignore
function key(value: unknown): Key {
  const r = obj(value, KEY_FIELDS);
  const kty = str(r, "kty"), crv = str(r, "crv");
  if (kty !== "EC" || crv !== "P-256") fail("CLASSROOM_UNTRUSTED_TARGET", "Unsupported invite key");
  return { kty, crv, x: fixed(r, "x", 32), y: fixed(r, "y", 32) };
}
// prettier-ignore
function invite(value: unknown): Invite {
  const r = obj(value, INVITE_FIELDS);
  if (int(r, "version") !== VERSION) fail("CLASSROOM_UNTRUSTED_TARGET", "Unsupported invite version");
  const expiresAt = int(r, "expiresAt"), inviteCode = str(r, "inviteCode");
  if (expiresAt <= 0) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid expiry");
  decodeBase64Url(inviteCode, 16, MAX_BYTES);
  return {
    version: VERSION, origin: https(str(r, "origin")), installationId: fixed(r, "installationId", 32),
    publicKey: key(r.publicKey), runId: str(r, "runId"), classroomId: fixed(r, "classroomId", 32),
    inviteCode, expiresAt,
  };
}
// prettier-ignore
function proof(value: unknown): Proof {
  const r = obj(value, PROOF_FIELDS);
  if (int(r, "version") !== VERSION) fail("CLASSROOM_UNTRUSTED_TARGET", "Unsupported proof version");
  const nonce = str(r, "nonce");
  decodeBase64Url(nonce, 16, MAX_BYTES);
  return { version: VERSION, origin: https(str(r, "origin")), installationId: fixed(r, "installationId", 32), runId: str(r, "runId"), nonce };
}

// prettier-ignore
export function invitePayloadBytes(payload: Invite): Uint8Array { return canonical(invite(payload), INVITE_FIELDS); }
// prettier-ignore
export function proofPayloadBytes(payload: Proof): Uint8Array { return canonical(proof(payload), PROOF_FIELDS); }
// prettier-ignore
export function installationIdBytes(value: Key): Uint8Array {
  const parsed = key(value);
  return canonical({ crv: parsed.crv, kty: parsed.kty, x: parsed.x, y: parsed.y }, INSTALLATION_ID_FIELDS);
}
// prettier-ignore
export function createEnvelope(payload: Uint8Array, signature: Uint8Array): Envelope {
  if (payload.length === 0 || payload.length > MAX_BYTES) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid payload length");
  if (signature.length !== ES256_SIGNATURE_BYTES) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid ES256 signature");
  return { payload: encodeBase64Url(payload), signature: encodeBase64Url(signature) };
}
// prettier-ignore
function envelope(value: unknown): Envelope {
  const r = obj(value, ["payload", "signature"]);
  const payload = str(r, "payload"), signature = str(r, "signature");
  decodeBase64Url(payload, 1, MAX_BYTES);
  decodeBase64Url(signature, ES256_SIGNATURE_BYTES, ES256_SIGNATURE_BYTES);
  return { payload, signature };
}
// prettier-ignore
function decoded(value: unknown): DecodedEnvelope {
  if (value instanceof Uint8Array) value = readJson(value);
  const parsed = envelope(value);
  return {
    ...parsed, payloadBytes: decodeBase64Url(parsed.payload, 1, MAX_BYTES),
    signatureBytes: decodeBase64Url(parsed.signature, ES256_SIGNATURE_BYTES, ES256_SIGNATURE_BYTES),
  };
}
// prettier-ignore
export function envelopeBytes(value: Envelope): Uint8Array { return canonical(envelope(value), ["payload", "signature"]); }
// prettier-ignore
export function parseSignedEnvelope(value: unknown): DecodedEnvelope { return decoded(value); }
// prettier-ignore
export function parseInviteEnvelope(value: unknown): DecodedEnvelope & { invite: Invite } {
  const parsed = decoded(value);
  return { ...parsed, invite: invite(readJson(parsed.payloadBytes)) };
}
// prettier-ignore
export function parseProofEnvelope(value: unknown): DecodedEnvelope & { proof: Proof } {
  const parsed = decoded(value);
  return { ...parsed, proof: proof(readJson(parsed.payloadBytes)) };
}

// prettier-ignore
export function buildInviteQrUrl(studentUrl: string, value: Envelope): string {
  if (url(studentUrl).href !== STUDENT) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid student page URL");
  return STUDENT + "#invite=" + encodeBase64Url(envelopeBytes(value));
}
// prettier-ignore
export function parseInviteQrUrl(value: string): { studentUrl: string; envelope: DecodedEnvelope } {
  const parsed = url(value);
  if (parsed.username || parsed.password || parsed.search || parsed.origin + parsed.pathname !== STUDENT || !parsed.hash.startsWith("#invite=")) fail("CLASSROOM_UNTRUSTED_TARGET", "Invalid invite QR URL");
  const bytes = decodeBase64Url(parsed.hash.slice(8), 1, MAX_BYTES);
  return { studentUrl: STUDENT, envelope: decoded(readJson(bytes)) };
}

// prettier-ignore
export function buildProofRequest(nonce: Uint8Array): { nonce: string } {
  if (nonce.length < 16) fail("CLASSROOM_UNTRUSTED_TARGET", "Nonce too short");
  return { nonce: encodeBase64Url(nonce) };
}
// prettier-ignore
export function parseProofRequest(value: unknown): { nonce: string } {
  const r = obj(value, ["nonce"]), nonce = str(r, "nonce");
  decodeBase64Url(nonce, 16, MAX_BYTES);
  return { nonce };
}
// prettier-ignore
export function assertInviteNotExpired(value: Invite, now = Date.now()): void {
  if (value.expiresAt <= now) fail("CLASSROOM_INVITE_EXPIRED", "Invite expired");
}
// prettier-ignore
export function assertProofMatchesInvite(value: Proof, inviteValue: Invite, nonce: string): void {
  decodeBase64Url(nonce, 16, MAX_BYTES);
  assertInviteNotExpired(inviteValue);
  if (value.origin !== inviteValue.origin || value.installationId !== inviteValue.installationId ||
      value.runId !== inviteValue.runId || value.nonce !== nonce) fail("CLASSROOM_UNTRUSTED_TARGET", "Proof does not match invitation");
}
