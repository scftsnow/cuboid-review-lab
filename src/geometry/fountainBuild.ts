import {
  canPlacePlacement,
  type PlacedPart,
  type PlacementFailureCode,
} from "./assemblyPlacement";

export const FOUNTAIN_GRID = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 14, y: 11, z: 14 },
} as const;

export function validateFountainBuild(
  placements: readonly PlacedPart[],
): PlacementFailureCode | null {
  const pending = [...placements];
  const supported: PlacedPart[] = [];
  while (pending.length > 0) {
    let added = false;
    for (const [index, part] of pending.entries()) {
      const result = canPlacePlacement(part, supported, FOUNTAIN_GRID);
      if (!result.ok) {
        if (result.code !== "NO_CONTACT") return result.code;
        continue;
      }
      supported.push(result.placement);
      pending.splice(index, 1);
      added = true;
      break;
    }
    if (!added) return "NO_CONTACT";
  }
  return null;
}
