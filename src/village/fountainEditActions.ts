import { rotatedSize } from "../geometry/assemblyPlacement";
import {
  FOUNTAIN_GRID,
  validateFountainBuild,
} from "../geometry/fountainBuild";
import type {
  WorkshopFace,
  WorkshopPart,
  WorkshopStroke,
} from "../progress/workshopParts";
import type { FountainBox } from "./fountainDraftStorage";
import type {
  FountainDrop,
  FountainHit,
  FountainPreview,
} from "./fountainInteraction";
import { DEFAULT_WORKSHOP_FACE_COLOR } from "./workshopFacePainting";

export function replaceFountainBox(
  placements: readonly FountainBox[],
  box: FountainBox,
) {
  return placements.some(({ placementId }) => placementId === box.placementId)
    ? placements.map((current) =>
        current.placementId === box.placementId ? box : current,
      )
    : [...placements, box];
}

export function previewFountainBox(
  placements: readonly FountainBox[],
  box: FountainBox,
): FountainPreview {
  return {
    box,
    failure: validateFountainBuild(replaceFountainBox(placements, box)),
  };
}

export function newFountainBox(
  part: WorkshopPart,
  placements: readonly FountainBox[],
) {
  const box: FountainBox = {
    placementId: crypto.randomUUID(),
    partId: part.id,
    size: part.dimensions,
    origin: { x: 7, y: 0, z: 7 },
    rotation: 0,
    faces: part.faces,
  };
  const rows = FOUNTAIN_GRID.max.z - box.size.depth + 2;
  const columns = FOUNTAIN_GRID.max.x - box.size.width + 2;
  const origins = Array.from({ length: rows * columns }, (_, index) => ({
    x: index % columns,
    y: 0,
    z: Math.floor(index / columns),
  })).sort(
    (a, b) => Math.hypot(a.x - 7, a.z - 7) - Math.hypot(b.x - 7, b.z - 7),
  );
  for (const origin of origins) {
    const candidate = previewFountainBox(placements, { ...box, origin });
    if (!candidate.failure) return candidate;
  }
  return previewFountainBox(placements, box);
}

export function boxAtDrop(
  box: FountainBox,
  { origin, normal }: FountainDrop,
  offset: { x: number; z: number },
): FountainBox {
  const size = rotatedSize(box.size, box.rotation)!;
  return {
    ...box,
    origin: {
      x:
        origin.x -
        (normal.x < 0 ? size.width - 1 : normal.x > 0 ? 0 : offset.x),
      y: origin.y - (normal.y < 0 ? size.height - 1 : 0),
      z:
        origin.z -
        (normal.z < 0 ? size.depth - 1 : normal.z > 0 ? 0 : offset.z),
    },
  };
}

export function boxAfterResize(
  box: FountainBox,
  control: NonNullable<FountainHit["resize"]>,
  dx: number,
  dy: number,
): FountainBox {
  const { pixels, axis } = control;
  const squared = pixels.x ** 2 + pixels.y ** 2;
  if (squared < 1) return box;
  const delta = Math.round((dx * pixels.x + dy * pixels.y) / squared);
  const resize = (value: number) => Math.max(1, Math.min(6, value + delta));
  const rotated = box.rotation % 2 === 1;
  return {
    ...box,
    size: {
      width:
        axis === "corner" || axis === (rotated ? "z" : "x")
          ? resize(box.size.width)
          : box.size.width,
      height:
        axis === "corner" || axis === "y"
          ? resize(box.size.height)
          : box.size.height,
      depth:
        axis === "corner" || axis === (rotated ? "x" : "z")
          ? resize(box.size.depth)
          : box.size.depth,
    },
  };
}

export function decorateFountainBox(
  box: FountainBox,
  face: WorkshopFace,
  paint: { color: string } | { stroke: WorkshopStroke },
): FountainBox {
  const design = box.faces?.[face] ?? {
    color: DEFAULT_WORKSHOP_FACE_COLOR,
    strokes: [],
  };
  return {
    ...box,
    faces: {
      ...box.faces,
      [face]:
        "stroke" in paint
          ? { ...design, strokes: [...design.strokes, paint.stroke] }
          : { ...design, color: paint.color },
    },
  };
}
