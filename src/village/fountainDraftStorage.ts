import {
  canPlacePlacement,
  type PlacedPart,
} from "../geometry/assemblyPlacement";
import { FOUNTAIN_GRID } from "./fountainAssemblyScene";

export type FountainDraft = {
  title: string;
  placements: readonly PlacedPart[];
};

const EMPTY_DRAFT: FountainDraft = { title: "", placements: [] };

function draftKey(memberId: string): string {
  return "boxcraft.fountain.draft.v1.member." + memberId;
}

export function readFountainDraft(memberId: string): FountainDraft {
  try {
    const stored = localStorage.getItem(draftKey(memberId));
    if (stored === null) return EMPTY_DRAFT;
    const draft = JSON.parse(stored) as Partial<FountainDraft> | null;
    if (typeof draft?.title !== "string" || !Array.isArray(draft.placements))
      return EMPTY_DRAFT;
    const placements: PlacedPart[] = [];
    for (const candidate of draft.placements) {
      const result = canPlacePlacement(candidate, placements, FOUNTAIN_GRID);
      if (!result.ok) return EMPTY_DRAFT;
      placements.push(result.placement);
    }
    return { title: draft.title, placements };
  } catch {
    return EMPTY_DRAFT;
  }
}

export function writeFountainDraft(
  memberId: string,
  draft: FountainDraft = EMPTY_DRAFT,
): boolean {
  try {
    const key = draftKey(memberId);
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
