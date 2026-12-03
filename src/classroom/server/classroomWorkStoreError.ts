import {
  classroomWorkErrorStatus,
  type ClassroomWorkErrorCode,
} from "../classroomWorkContract";

export class ClassroomWorkStoreError extends Error {
  readonly code: ClassroomWorkErrorCode;
  readonly status: number;

  constructor(code: ClassroomWorkErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ClassroomWorkStoreError";
    this.code = code;
    this.status = status ?? classroomWorkErrorStatus(code);
  }
}

export const storeError = (
  code: ClassroomWorkErrorCode,
  message: string,
  status?: number,
) => new ClassroomWorkStoreError(code, message, status);
