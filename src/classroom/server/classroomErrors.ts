import { WORKSHOPS_REQUIRED_FOR_WORK } from "../classroomProgressContract.js";

export type ClassroomErrorCode =
  | "CLASSROOM_WRONG_ROLE"
  | "CLASSROOM_FORBIDDEN"
  | "CLASSROOM_INVITE_EXPIRED"
  | "CLASSROOM_UNTRUSTED_TARGET"
  | "CLASSROOM_TRANSPORT_FAILED"
  | "CLASSROOM_STORAGE_FAILED"
  | "TEACHER_HOST_START_FAILED"
  | "TUNNEL_NOT_READY"
  | "PRESENCE_INVALID_FRAME"
  | "INSTALL_ASSET_VERIFY_FAILED";

export type ClassroomErrorPayload = {
  status: number;
  message: string;
  code?: ClassroomErrorCode;
};

const statuses: Record<ClassroomErrorCode, number> = {
  CLASSROOM_WRONG_ROLE: 403,
  CLASSROOM_FORBIDDEN: 401,
  CLASSROOM_INVITE_EXPIRED: 410,
  CLASSROOM_UNTRUSTED_TARGET: 400,
  CLASSROOM_TRANSPORT_FAILED: 503,
  CLASSROOM_STORAGE_FAILED: 500,
  TEACHER_HOST_START_FAILED: 500,
  TUNNEL_NOT_READY: 503,
  PRESENCE_INVALID_FRAME: 400,
  INSTALL_ASSET_VERIFY_FAILED: 500,
};

const messages: Record<ClassroomErrorCode, string> = {
  CLASSROOM_WRONG_ROLE: "이 기능을 사용할 수 있는 역할이 아니에요.",
  CLASSROOM_FORBIDDEN: "학급에 다시 접속해 주세요.",
  CLASSROOM_INVITE_EXPIRED: "초대가 만료됐어요. 새 QR을 스캔해 주세요.",
  CLASSROOM_UNTRUSTED_TARGET:
    "학급 주소를 확인할 수 없어요. 새 QR을 스캔해 주세요.",
  CLASSROOM_TRANSPORT_FAILED: "연결이 끊겼어요. 다시 시도해 주세요.",
  CLASSROOM_STORAGE_FAILED: "학급 정보를 저장하지 못했어요.",
  TEACHER_HOST_START_FAILED: "교사 서버를 시작하지 못했어요.",
  TUNNEL_NOT_READY: "공개 주소를 준비하지 못했어요.",
  PRESENCE_INVALID_FRAME: "위치 정보를 확인할 수 없어요.",
  INSTALL_ASSET_VERIFY_FAILED: "설치 파일을 확인하지 못했어요.",
};

const fallbackMessage = "학급에 연결하지 못했어요.";

const trustedLegacyMessages = new Set([
  WORKSHOPS_REQUIRED_FOR_WORK,
  "그 이름의 학급을 찾을 수 없어요.",
  "캐릭터를 골라 주세요.",
  "캐릭터 위치를 확인할 수 없어요.",
  "학급 인증을 확인할 수 없어요.",
  "학급 역할을 확인할 수 없어요.",
  "학급에 다시 접속해 주세요.",
  "학생만 작품을 등록할 수 있어요.",
  "교사만 이 기능을 사용할 수 있어요.",
  "같은 이름의 학급이 이미 열려 있어요.",
  "이 학급에 같은 이름을 쓰는 사람이 있어요.",
  "보낸 내용을 읽을 수 없어요.",
  "보낸 내용을 확인해 주세요.",
  "작품 내용이 너무 커요.",
  "입력 내용이 너무 길어요.",
  "요청한 학급 기능을 찾을 수 없어요.",
]);

const legacyCodes = new Map<string, ClassroomErrorCode>([
  ["학급 인증을 확인할 수 없어요.", "CLASSROOM_FORBIDDEN"],
  ["학급 역할을 확인할 수 없어요.", "CLASSROOM_FORBIDDEN"],
  ["학급에 다시 접속해 주세요.", "CLASSROOM_FORBIDDEN"],
  ["학생만 작품을 등록할 수 있어요.", "CLASSROOM_WRONG_ROLE"],
  ["교사만 이 기능을 사용할 수 있어요.", "CLASSROOM_WRONG_ROLE"],
  ["캐릭터 위치를 확인할 수 없어요.", "PRESENCE_INVALID_FRAME"],
]);

function isTrustedLegacyMessage(message: string): boolean {
  return (
    trustedLegacyMessages.has(message) ||
    /^학급 이름은 1~\d+자로 입력해 주세요\.$/.test(message) ||
    /^사용자 이름은 1~\d+자로 입력해 주세요\.$/.test(message)
  );
}

export class ClassroomError extends Error {
  readonly status: number;
  readonly code?: ClassroomErrorCode;

  constructor(status: number, message: string, code?: ClassroomErrorCode) {
    super(message);
    this.name = "ClassroomError";
    this.status = status;
    this.code = code;
  }
}

export function classroomErrorStatus(code: ClassroomErrorCode): number {
  return statuses[code];
}

export function classroomErrorMessage(code: ClassroomErrorCode): string {
  return messages[code];
}

export function classroomError(
  code: ClassroomErrorCode,
  message = messages[code],
  status = statuses[code],
): ClassroomError {
  return new ClassroomError(status, message, code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isErrorCode(value: unknown): value is ClassroomErrorCode {
  return typeof value === "string" && Object.hasOwn(statuses, value);
}

function legacyErrorPayload(
  status: unknown,
  message: unknown,
): ClassroomErrorPayload {
  if (
    typeof status !== "number" ||
    !Number.isInteger(status) ||
    status < 400 ||
    status > 599 ||
    typeof message !== "string" ||
    !isTrustedLegacyMessage(message)
  ) {
    return { status: 500, message: fallbackMessage };
  }
  return trustedErrorPayload(status, message);
}

function trustedErrorPayload(
  status: number,
  message: string,
): ClassroomErrorPayload {
  if (!isTrustedLegacyMessage(message)) {
    return { status: 500, message: fallbackMessage };
  }
  const code = legacyCodes.get(message);
  return code ? { status, message, code } : { status, message };
}

export function classroomErrorPayload(value: unknown): ClassroomErrorPayload {
  if (value instanceof ClassroomError) {
    if (isErrorCode(value.code)) {
      return {
        status: statuses[value.code],
        message: messages[value.code],
        code: value.code,
      };
    }
    return trustedErrorPayload(value.status, value.message);
  }
  if (value instanceof Error) {
    return legacyErrorPayload(
      (value as Error & { status?: unknown }).status,
      value.message,
    );
  }
  if (isRecord(value) && isErrorCode(value.code)) {
    return {
      status: statuses[value.code],
      message: messages[value.code],
      code: value.code,
    };
  }
  return { status: 500, message: fallbackMessage };
}

export const classroomErrorResponse = classroomErrorPayload;
