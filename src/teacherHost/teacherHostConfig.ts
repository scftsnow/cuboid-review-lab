import { isAbsolute, resolve } from "node:path";

export const TEACHER_LOOPBACK_HOST = "127.0.0.1";
export const DEFAULT_TEACHER_PORT = 48631;
export const DEFAULT_STUDENT_PORT = 0;

export const STUDENT_PAGE_ORIGIN = "https://scftsnow.github.io";
export const STUDENT_PAGE_PATH = "/cuboid-review-lab/student/";
export const STUDENT_PAGE_URL = `${STUDENT_PAGE_ORIGIN}${STUDENT_PAGE_PATH}`;

export const DEFAULT_RELAY_BASE =
  "https://boxcraft-relay.cuboid-review-lab.workers.dev";

export type TeacherHostConfigErrorCode =
  | "TEACHER_HOST_INVALID_INPUT"
  | "TEACHER_HOST_INVALID_PATH"
  | "TEACHER_HOST_INVALID_PORT"
  | "TEACHER_HOST_INVALID_RELAY"
  | "TEACHER_HOST_INVALID_STUDENT_URL"
  | "TEACHER_HOST_UNSUPPORTED_OVERRIDE";

export interface TeacherHostConfig {
  dbPath: string;
  identityDir: string;
  staticRoot: string;
  cloudflaredPath: string;
  teacherPort: number;
  studentPort: number;
  studentPageUrl: string;
  studentPageOrigin: string;
  relayBase?: string;
}

export interface TeacherHostFixtureOverrides {
  dbPath?: string;
  identityDir?: string;
  staticRoot?: string;
  cloudflaredPath?: string;
  teacherPort?: number;
  studentPort?: number;
  studentPageUrl?: string;
  relayBase?: string;
}

export interface TeacherHostInput {
  userDataDir: string;
  resourcesPath: string;
  overrides?: TeacherHostFixtureOverrides;
}

const OVERRIDE_KEYS = new Set<keyof TeacherHostFixtureOverrides>([
  "dbPath",
  "identityDir",
  "staticRoot",
  "cloudflaredPath",
  "teacherPort",
  "studentPort",
  "studentPageUrl",
  "relayBase",
]);

export class TeacherHostConfigError extends Error {
  readonly code: TeacherHostConfigErrorCode;

  constructor(code: TeacherHostConfigErrorCode, message: string) {
    super(message);
    this.name = "TeacherHostConfigError";
    this.code = code;
  }
}

function fail(code: TeacherHostConfigErrorCode, message: string): never {
  throw new TeacherHostConfigError(code, message);
}

function absolutePath(value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.includes("\0") ||
    !isAbsolute(value)
  ) {
    fail("TEACHER_HOST_INVALID_PATH", `${label} must be an absolute path`);
  }
  return resolve(value);
}

function port(value: unknown, label: string, allowEphemeral: boolean): number {
  const minimum = allowEphemeral ? 0 : 1;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < minimum ||
    value > 65535
  ) {
    fail("TEACHER_HOST_INVALID_PORT", `${label} must be a valid TCP port`);
  }
  return value;
}

function studentPage(value: unknown): { url: string; origin: string } {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail("TEACHER_HOST_INVALID_STUDENT_URL", "Student page URL is required");
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    fail(
      "TEACHER_HOST_INVALID_STUDENT_URL",
      "Student page URL must be an absolute HTTPS URL",
    );
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.origin !== STUDENT_PAGE_ORIGIN ||
    parsed.pathname !== STUDENT_PAGE_PATH ||
    parsed.search.length > 0 ||
    parsed.hash.length > 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0
  ) {
    fail(
      "TEACHER_HOST_INVALID_STUDENT_URL",
      "Student page URL must be the fixed Pages student entry",
    );
  }
  return { url: parsed.toString(), origin: parsed.origin };
}

function relayBase(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0)
    fail("TEACHER_HOST_INVALID_RELAY", "Relay base URL is required");
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    fail("TEACHER_HOST_INVALID_RELAY", "Relay base URL must be absolute");
  }
  const path = parsed.pathname.replace(/\/+$/, "");
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    value !== parsed.origin + path ||
    (parsed.protocol === "http:" &&
      !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname))
  )
    fail(
      "TEACHER_HOST_INVALID_RELAY",
      "Relay base URL must be a loopback HTTP or HTTPS base",
    );
  return parsed.origin + path;
}

function readOverrides(value: unknown): TeacherHostFixtureOverrides {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail("TEACHER_HOST_UNSUPPORTED_OVERRIDE", "Overrides must be an object");
  }
  for (const key of Object.keys(value)) {
    if (!OVERRIDE_KEYS.has(key as keyof TeacherHostFixtureOverrides)) {
      fail(
        "TEACHER_HOST_UNSUPPORTED_OVERRIDE",
        "Unsupported teacher host override",
      );
    }
  }
  return value as TeacherHostFixtureOverrides;
}

export function readTeacherHostConfig(
  input: TeacherHostInput,
): TeacherHostConfig {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    fail("TEACHER_HOST_INVALID_INPUT", "Teacher host input is required");
  }

  const userDataDir = absolutePath(input.userDataDir, "userDataDir");
  const resourcesPath = absolutePath(input.resourcesPath, "resourcesPath");
  const overrides = readOverrides(input.overrides);

  const dbPath = absolutePath(
    overrides.dbPath ?? resolve(userDataDir, "classrooms.sqlite"),
    "dbPath",
  );
  const identityDir = absolutePath(
    overrides.identityDir ?? resolve(userDataDir, "identity"),
    "identityDir",
  );
  const staticRoot = absolutePath(
    overrides.staticRoot ?? resolve(resourcesPath, "web"),
    "staticRoot",
  );
  const cloudflaredPath = absolutePath(
    overrides.cloudflaredPath ??
      resolve(resourcesPath, "cloudflared-windows-amd64.exe"),
    "cloudflaredPath",
  );

  const teacherPort = port(
    overrides.teacherPort ?? DEFAULT_TEACHER_PORT,
    "teacherPort",
    false,
  );
  const studentPort = port(
    overrides.studentPort ?? DEFAULT_STUDENT_PORT,
    "studentPort",
    true,
  );
  if (studentPort === teacherPort) {
    fail(
      "TEACHER_HOST_INVALID_PORT",
      "Student port must differ from teacher port",
    );
  }

  const page = studentPage(overrides.studentPageUrl ?? STUDENT_PAGE_URL);
  const relay = relayBase(overrides.relayBase ?? DEFAULT_RELAY_BASE);

  return {
    dbPath,
    identityDir,
    staticRoot,
    cloudflaredPath,
    teacherPort,
    studentPort,
    studentPageUrl: page.url,
    studentPageOrigin: page.origin,
    ...(relay ? { relayBase: relay } : {}),
  };
}
