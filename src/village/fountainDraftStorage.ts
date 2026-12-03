import type { ClassroomWorkDetail } from "../classroom/classroomWorkContract";
import type { PlacedPart } from "../geometry/assemblyPlacement";
import { validateFountainBuild } from "../geometry/fountainBuild";
import { isWorkshopPart, type WorkshopFaces } from "../progress/workshopParts";

export type FountainBox = PlacedPart & { faces?: WorkshopFaces };

export type FountainDraft = {
  title: string;
  placements: readonly FountainBox[];
};

const EMPTY_DRAFT: FountainDraft = { title: "", placements: [] };

function draftKey(memberId: string, workId?: string): string {
  const prefix = "boxcraft.fountain.draft.v1.member." + memberId;
  return workId ? prefix + ".work." + workId : prefix;
}

export function draftFromWork(work: ClassroomWorkDetail): FountainDraft {
  const parts = new Map(work.parts.map((part) => [part.id, part]));
  return {
    title: work.title,
    placements: work.placements.flatMap((item) => {
      const part = parts.get(item.partId);
      if (!part) return [];
      return [
        {
          placementId: item.id,
          partId: item.partId,
          size: item.size ?? part.dimensions,
          origin: item.position,
          rotation: item.rotation,
          faces: item.faces ?? part.faces,
        },
      ];
    }),
  };
}

export function readFountainDraft(
  memberId: string,
  work?: ClassroomWorkDetail,
): FountainDraft {
  const initial = work ? draftFromWork(work) : EMPTY_DRAFT;
  try {
    const stored = localStorage.getItem(draftKey(memberId, work?.workId));
    if (stored === null) return initial;
    const draft = JSON.parse(stored) as Partial<FountainDraft> | null;
    if (typeof draft?.title !== "string" || !Array.isArray(draft.placements))
      return initial;
    const hasValidFaces = draft.placements.every(
      (item) =>
        item &&
        isWorkshopPart({
          id: item.partId,
          dimensions: item.size,
          faces: item.faces,
        }),
    );
    if (!hasValidFaces || validateFountainBuild(draft.placements))
      return initial;
    return { title: draft.title, placements: draft.placements };
  } catch {
    return initial;
  }
}

export function writeFountainDraft(
  memberId: string,
  draft: FountainDraft = EMPTY_DRAFT,
  workId?: string,
): boolean {
  try {
    const key = draftKey(memberId, workId);
    if (draft.title.length === 0 && draft.placements.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(draft));
    }
    return true;
  } catch {
    return false;
  }
}
