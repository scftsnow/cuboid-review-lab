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

export function classroomErrorPayload(
  value: unknown,
  safeMessage = fallbackMessage,
): ClassroomErrorPayload {
  if (value instanceof ClassroomError) {
    return value.code === undefined
      ? { status: value.status, message: value.message }
      : { status: value.status, message: value.message, code: value.code };
  }
  if (isRecord(value) && isErrorCode(value.code)) {
    const status =
      typeof value.status === "number" && Number.isInteger(value.status)
        ? value.status
        : statuses[value.code];
    return { status, message: messages[value.code], code: value.code };
  }
  return { status: 500, message: safeMessage };
}

export const classroomErrorResponse = classroomErrorPayload;
