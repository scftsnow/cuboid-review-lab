import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ClassroomSession, Profile } from "../classroomContract";
import { createClassroomProgressStore } from "./classroomProgressStore";

export type ClassroomRoom = { key: string; name: string; expiresAt: number };
export type ClassroomMember = Omit<ClassroomSession, "profile" | "token"> &
  Profile & { roomKey: string };

const memberFields = `SELECT m.id, m.room_key AS roomKey, m.name, m.avatar AS avatarId,
    m.role, m.spawn_index AS spawnIndex, r.name AS className
  FROM members m JOIN rooms r ON r.key = m.room_key`;

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function openClassroomStore(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS rooms (
      key TEXT PRIMARY KEY, name TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE,
      room_key TEXT NOT NULL REFERENCES rooms(key) ON DELETE CASCADE,
      name_key TEXT NOT NULL, name TEXT NOT NULL, avatar TEXT NOT NULL,
      role TEXT NOT NULL, spawn_index INTEGER NOT NULL,
      UNIQUE (room_key, name_key)
    );
  `);

  const findRoom = db.prepare(
    "SELECT key, name, expires_at AS expiresAt FROM rooms WHERE key = ? AND expires_at > ?",
  );
  const insertRoom = db.prepare(
    "INSERT INTO rooms (key, name, expires_at) VALUES (?, ?, ?)",
  );
  const expireRooms = db.prepare("DELETE FROM rooms WHERE expires_at <= ?");
  const findToken = db.prepare(
    `${memberFields} WHERE m.token_hash = ? AND r.expires_at > ?`,
  );
  const findName = db.prepare(
    "SELECT id FROM members WHERE room_key = ? AND name_key = ?",
  );
  const members = db.prepare(`${memberFields} WHERE m.room_key = ?`);
  const insertMember = db.prepare(
    "INSERT INTO members VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const deleteMember = db.prepare("DELETE FROM members WHERE id = ?");
  const countMembers = db.prepare(
    "SELECT COUNT(*) AS size FROM members WHERE room_key = ?",
  );
  const progress = createClassroomProgressStore(db);

  function transact<T>(work: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = work();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  return {
    connection: db,
    transact,
    progress,
    close: () => db.close(),
    findRoom: (key: string, now: number) =>
      findRoom.get(key, now) as ClassroomRoom | undefined,
    createRoom: ({ key, name, expiresAt }: ClassroomRoom) =>
      insertRoom.run(key, name, expiresAt),
    expire: (now: number) => expireRooms.run(now),
    findToken: (token: string, now: number) =>
      findToken.get(tokenHash(token), now) as ClassroomMember | undefined,
    findName: (key: string, nameKey: string) =>
      findName.get(key, nameKey) as { id: string } | undefined,
    members: (key: string) => members.all(key) as ClassroomMember[],
    memberCount: (key: string) => Number(countMembers.get(key)?.size),
    removeMember: (id: string) => deleteMember.run(id),
    insertMember(
      key: string,
      nameKey: string,
      { id, token, role, spawnIndex, profile }: ClassroomSession,
    ) {
      insertMember.run(
        id,
        tokenHash(token),
        key,
        nameKey,
        profile.name,
        profile.avatarId,
        role,
        spawnIndex,
      );
    },
  };
}
