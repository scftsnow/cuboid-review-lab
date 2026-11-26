import { DatabaseSync } from "node:sqlite";
import type { WorkshopProgress } from "../classroomProgressContract";

export function createClassroomProgressStore(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS member_progress (
      member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
      workshops TEXT NOT NULL
    )
  `);

  const upsert = db.prepare(`
    INSERT INTO member_progress (member_id, workshops) VALUES (?, ?)
    ON CONFLICT(member_id) DO UPDATE SET workshops = excluded.workshops
  `);
  const select = db.prepare(
    "SELECT workshops FROM member_progress WHERE member_id = ?",
  );

  return {
    write(studentId: string, workshops: WorkshopProgress[]): void {
      upsert.run(studentId, JSON.stringify(workshops));
    },
    read(studentId: string): WorkshopProgress[] {
      const row = select.get(studentId) as { workshops: string } | undefined;
      return row === undefined
        ? []
        : (JSON.parse(row.workshops) as WorkshopProgress[]);
    },
  };
}
