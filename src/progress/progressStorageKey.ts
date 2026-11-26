import { PROGRESS_STORAGE_KEY } from "./storage";

const MEMBER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export const INVALID_PROGRESS_MEMBER_ID = "INVALID_PROGRESS_MEMBER_ID";

export function isValidProgressMemberId(value: unknown): value is string {
  return typeof value === "string" && MEMBER_ID_PATTERN.test(value);
}

export function progressStorageKey(memberId: string | null): string {
  if (memberId === null) {
    return PROGRESS_STORAGE_KEY;
  }
  if (!isValidProgressMemberId(memberId)) {
    throw new TypeError(INVALID_PROGRESS_MEMBER_ID);
  }
  return `${PROGRESS_STORAGE_KEY}.member.${memberId}`;
}
