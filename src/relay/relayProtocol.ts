export type RelayHeaders = Record<string, string>;

export type RelayToTeacher =
  | {
      type: "http-request";
      id: string;
      method: string;
      path: string;
      headers: RelayHeaders;
      body: string;
    }
  | { type: "ws-open"; id: string; path: string; headers: RelayHeaders }
  | { type: "ws-message"; id: string; data: string }
  | { type: "ws-close"; id: string };

export type TeacherToRelay =
  | {
      type: "http-response";
      id: string;
      status: number;
      headers: RelayHeaders;
      body: string;
    }
  | { type: "ws-opened"; id: string }
  | { type: "ws-message"; id: string; data: string }
  | { type: "ws-closed"; id: string };

export const MAX_RELAY_BODY_CHARS = 4 * 1024 * 1024;
export const MAX_RELAY_MESSAGE_CHARS = 1024 * 1024;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const METHOD = /^(?:GET|HEAD|POST|OPTIONS)$/;
const PATH = /^\/(?!\/)[A-Za-z0-9._~!$&'()*+,;=:@%/-]{0,2047}$/;
const HEADER_NAME = /^[a-z0-9-]{1,64}$/;
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]{0,4096}$/;
const BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

type Record_ = Record<string, unknown>;

function record(value: unknown, fields: string[]): Record_ | null {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return null;
  const keys = Object.keys(value);
  if (keys.length !== fields.length || fields.some((f) => !keys.includes(f)))
    return null;
  return value as Record_;
}

function text(value: unknown, pattern: RegExp): string | null {
  return typeof value === "string" && pattern.test(value) ? value : null;
}

function headers(value: unknown): RelayHeaders | null {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return null;
  const entries = Object.entries(value);
  if (entries.length > 32) return null;
  const result: RelayHeaders = {};
  for (const [name, headerValue] of entries) {
    if (!HEADER_NAME.test(name)) return null;
    if (typeof headerValue !== "string" || !HEADER_VALUE.test(headerValue))
      return null;
    result[name] = headerValue;
  }
  return result;
}

export function parseTeacherFrame(value: unknown): TeacherToRelay | null {
  if (typeof value !== "object" || value === null) return null;
  const type = (value as Record_).type;
  if (type === "http-response") {
    const r = record(value, ["type", "id", "status", "headers", "body"]);
    const id = r && text(r.id, ID);
    const status = r?.status;
    const parsedHeaders = r && headers(r.headers);
    const body = r && text(r.body, BASE64);
    if (
      !id ||
      !parsedHeaders ||
      body === null ||
      body.length > MAX_RELAY_BODY_CHARS
    )
      return null;
    if (
      typeof status !== "number" ||
      !Number.isInteger(status) ||
      status < 200 ||
      status > 599
    )
      return null;
    return { type, id, status, headers: parsedHeaders, body };
  }
  if (type === "ws-opened" || type === "ws-closed") {
    const r = record(value, ["type", "id"]);
    const id = r && text(r.id, ID);
    return id ? { type, id } : null;
  }
  if (type === "ws-message") {
    const r = record(value, ["type", "id", "data"]);
    const id = r && text(r.id, ID);
    const data = r && text(r.data, /^[\s\S]*$/);
    if (!id || data === null || data.length > MAX_RELAY_MESSAGE_CHARS)
      return null;
    return { type, id, data };
  }
  return null;
}

export function parseRelayFrame(value: unknown): RelayToTeacher | null {
  if (typeof value !== "object" || value === null) return null;
  const type = (value as Record_).type;
  if (type === "http-request") {
    const r = record(value, [
      "type",
      "id",
      "method",
      "path",
      "headers",
      "body",
    ]);
    const id = r && text(r.id, ID);
    const method = r && text(r.method, METHOD);
    const path = r && text(r.path, PATH);
    const parsedHeaders = r && headers(r.headers);
    const body = r && text(r.body, BASE64);
    if (
      !id ||
      !method ||
      !path ||
      !parsedHeaders ||
      body === null ||
      body.length > MAX_RELAY_BODY_CHARS
    )
      return null;
    return { type, id, method, path, headers: parsedHeaders, body };
  }
  if (type === "ws-open") {
    const r = record(value, ["type", "id", "path", "headers"]);
    const id = r && text(r.id, ID);
    const path = r && text(r.path, PATH);
    const parsedHeaders = r && headers(r.headers);
    if (!id || !path || !parsedHeaders) return null;
    return { type, id, path, headers: parsedHeaders };
  }
  if (type === "ws-message") {
    const r = record(value, ["type", "id", "data"]);
    const id = r && text(r.id, ID);
    const data = r && text(r.data, /^[\s\S]*$/);
    if (!id || data === null || data.length > MAX_RELAY_MESSAGE_CHARS)
      return null;
    return { type, id, data };
  }
  if (type === "ws-close") {
    const r = record(value, ["type", "id"]);
    const id = r && text(r.id, ID);
    return id ? { type, id } : null;
  }
  return null;
}

export function decodeRelayFrame(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}
