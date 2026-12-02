import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { ALL_REWARD_IDS } from "../../progress/workshopRewardRules";
import {
  CLASSROOM_WORK_BODY_LIMIT,
  classroomWorkErrorStatus,
  normalizeClassroomWorkTitle,
  parseClassroomWorkDetailResponse,
  parseRegisterClassroomWorkRequest,
  type ClassroomWorkDetail,
  type ClassroomWorkErrorCode,
  type ClassroomWorkListResponse,
  type ClassroomWorkRegistration,
} from "../classroomWorkContract";

type Form = Record<string, unknown>;
type Member = {
  id: string;
  roomKey: string;
  role: string;
  authorName: string;
};
type WorkRow = { work_id: string; snapshot: string; roomKey: string };
type StoreSource = {
  db?: DatabaseSync;
  prepare?: DatabaseSync["prepare"];
  exec?: DatabaseSync["exec"];
  close?: () => void;
};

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

const storeError = (
  code: ClassroomWorkErrorCode,
  message: string,
  status?: number,
) => new ClassroomWorkStoreError(code, message, status);

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function databaseOf(source: DatabaseSync | StoreSource): DatabaseSync {
  if (source instanceof DatabaseSync) return source;
  if (
    typeof source.prepare === "function" &&
    typeof source.exec === "function"
  ) {
    return source as DatabaseSync;
  }
  if (source.db === undefined)
    throw storeError(
      "WORK_STORAGE_FAILED",
      "학급 작품 저장소에 연결할 수 없어요.",
    );
  return source.db;
}

function workIdOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.length > 0 && value.length <= 128 ? value : null;
}

export function createClassroomWorkStore(
  source: DatabaseSync | StoreSource,
  now: () => number = Date.now,
) {
  const db = databaseOf(source);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS classroom_works (
      work_id TEXT PRIMARY KEY,
      room_key TEXT NOT NULL REFERENCES rooms(key) ON DELETE CASCADE,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS classroom_works_room_order
      ON classroom_works(room_key, created_at);
  `);

  const findToken = db.prepare(
    "SELECT m.id, m.room_key AS roomKey, m.role, m.name AS authorName FROM members m JOIN rooms r ON r.key = m.room_key WHERE m.token_hash = ?",
  );
  const insertWork = db.prepare(`
    INSERT INTO classroom_works
      (work_id, room_key, member_id, title, snapshot, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const listWorks = db.prepare(
    "SELECT work_id, snapshot, room_key AS roomKey FROM classroom_works WHERE room_key = ? ORDER BY created_at, rowid",
  );
  const findWork = db.prepare(
    "SELECT work_id, snapshot, room_key AS roomKey FROM classroom_works WHERE work_id = ?",
  );
  const deleteWork = db.prepare(
    "DELETE FROM classroom_works WHERE work_id = ? AND room_key = ?",
  );

  function activeMember(form: Form): Member {
    const token = form.token;
    if (typeof token !== "string" || token.length === 0)
      throw storeError("CLASSROOM_FORBIDDEN", "학급에 다시 접속해 주세요.");
    const member = findToken.get(tokenHash(token)) as Member | undefined;
    if (member === undefined)
      throw storeError("CLASSROOM_FORBIDDEN", "학급에 다시 접속해 주세요.");
    return member;
  }

  function detailOf(row: WorkRow): ClassroomWorkDetail {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.snapshot);
    } catch {
      throw storeError("WORK_STORAGE_FAILED", "저장된 작품을 읽을 수 없어요.");
    }
    const detail = parseClassroomWorkDetailResponse(parsed);
    if (detail === null || detail.workId !== row.work_id)
      throw storeError("WORK_STORAGE_FAILED", "저장된 작품을 읽을 수 없어요.");
    return detail;
  }

  function registrationOf(form: Form): ClassroomWorkRegistration {
    const body = { ...form };
    delete body.token;
    if (Buffer.byteLength(JSON.stringify(body)) > CLASSROOM_WORK_BODY_LIMIT)
      throw storeError("PAYLOAD_TOO_LARGE", "작품 내용이 너무 커요.");
    if (normalizeClassroomWorkTitle(form.title) === null)
      throw storeError("INVALID_TITLE", "작품 이름을 확인해 주세요.");
    const registration = parseRegisterClassroomWorkRequest(body);
    if (
      registration === null ||
      registration.placements.length > ALL_REWARD_IDS.length
    )
      throw storeError(
        "INVALID_PARTS",
        "작품에 사용한 박스와 배치를 확인해 주세요.",
      );
    return registration;
  }

  function registerClassroomWork(form: Form): ClassroomWorkDetail {
    const member = activeMember(form);
    if (member.role !== "student")
      throw storeError(
        "CLASSROOM_FORBIDDEN",
        "학생만 작품을 등록할 수 있어요.",
        403,
      );
    const registration = registrationOf(form);
    const workId = randomUUID();
    const detail: ClassroomWorkDetail = {
      workId,
      title: registration.title,
      authorName: member.authorName,
      parts: registration.parts,
      placements: registration.placements,
    };
    let started = false;
    try {
      db.exec("BEGIN IMMEDIATE");
      started = true;
      insertWork.run(
        workId,
        member.roomKey,
        member.id,
        registration.title,
        JSON.stringify(detail),
        now(),
      );
      db.exec("COMMIT");
    } catch {
      if (started) db.exec("ROLLBACK");
      throw storeError(
        "WORK_STORAGE_FAILED",
        "작품을 저장하지 못했어요. 다시 시도해 주세요.",
      );
    }
    return detail;
  }

  function listClassroomWorks(form: Form): ClassroomWorkListResponse {
    const member = activeMember(form);
    const rows = listWorks.all(member.roomKey) as WorkRow[];
    return {
      works: rows.map((row) => {
        const detail = detailOf(row);
        return {
          workId: detail.workId,
          title: detail.title,
          authorName: detail.authorName,
        };
      }),
    };
  }

  function getClassroomWork(form: Form): ClassroomWorkDetail {
    const member = activeMember(form);
    const workId = workIdOf(form.workId);
    if (workId === null)
      throw storeError("INVALID_PARTS", "작품을 확인할 수 없어요.");
    const row = findWork.get(workId) as WorkRow | undefined;
    if (row === undefined || row.roomKey !== member.roomKey)
      throw storeError(
        "CLASSROOM_FORBIDDEN",
        "이 학급의 작품이 아니에요.",
        403,
      );
    return detailOf(row);
  }

  function deleteClassroomWork(form: Form): { deleted: true } {
    const member = activeMember(form);
    if (member.role !== "teacher")
      throw storeError(
        "CLASSROOM_FORBIDDEN",
        "교사만 작품을 삭제할 수 있어요.",
        403,
      );
    const workId = workIdOf(form.workId);
    if (workId === null)
      throw storeError("INVALID_PARTS", "작품을 확인할 수 없어요.");
    if (Number(deleteWork.run(workId, member.roomKey).changes) !== 1)
      throw storeError(
        "CLASSROOM_FORBIDDEN",
        "이 학급의 작품이 아니에요.",
        404,
      );
    return { deleted: true };
  }

  return {
    registerClassroomWork,
    listClassroomWorks,
    getClassroomWork,
    deleteClassroomWork,
    close: () => db.close(),
  };
}
