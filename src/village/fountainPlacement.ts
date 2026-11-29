import {
  canPlacePlacement,
  rotatedSize,
  type GridPoint,
  type PlacedPart,
  type QuarterTurn,
} from "../geometry/assemblyPlacement";
import type { WorkshopPart } from "../progress/workshopParts";
import {
  FOUNTAIN_GRID,
  type FountainCellIntent,
  type FountainGhostStateWrapper,
} from "./fountainAssemblyScene";

export function previewFountainPlacement(
  intent: FountainCellIntent,
  part: WorkshopPart,
  rotation: QuarterTurn,
  placementId: string,
  placements: readonly PlacedPart[],
): FountainGhostStateWrapper | null {
  const footprint = rotatedSize(part.dimensions, rotation);
  if (footprint === null) return null;

  const origin: GridPoint = { x: intent.x, y: intent.y, z: intent.z };
  if (intent.face === "west") origin.x -= footprint.width - 1;
  if (intent.face === "south") origin.z -= footprint.depth - 1;
  if (intent.face === "bottom") origin.y -= footprint.height - 1;

  const placement = {
    placementId,
    partId: part.id,
    size: { ...part.dimensions },
    origin,
    rotation,
  };
  return {
    placement,
    result: canPlacePlacement(placement, placements, FOUNTAIN_GRID),
  };
}
