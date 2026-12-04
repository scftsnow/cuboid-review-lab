import {
  publishStudentProgress,
  registerClassroomWork,
} from "../classroom/classroomClient";
import type { ClassroomSession } from "../classroom/classroomContract";
import { readStudentWorkshopProgress } from "../classroom/studentWorkshopProgress";
import type { WorkshopPart } from "../progress/workshopParts";
import type { FountainDraft } from "./fountainDraftStorage";

export async function publishFountainWork(
  session: ClassroomSession,
  draft: FountainDraft,
  parts: readonly WorkshopPart[],
  workId?: string,
) {
  const usedIds = new Set(draft.placements.map(({ partId }) => partId));
  if (session.role === "student") {
    await publishStudentProgress(
      session.token,
      readStudentWorkshopProgress(session.id),
    );
  }
  return registerClassroomWork(session.token, {
    ...(workId ? { workId } : {}),
    title: draft.title.trim(),
    parts: parts.filter(({ id }) => usedIds.has(id)),
    placements: draft.placements.map((box) => ({
      id: box.placementId,
      partId: box.partId,
      position: box.origin,
      rotation: box.rotation,
      size: box.size,
      faces: box.faces,
    })),
  });
}
