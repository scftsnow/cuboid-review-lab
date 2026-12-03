import { canPlacePlacement, rotatedSize } from "../geometry/assemblyPlacement";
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
  const { pixels } = control;
  const squared = pixels.x ** 2 + pixels.y ** 2;
  if (squared < 1) return box;
  const delta = Math.round((dx * pixels.x + dy * pixels.y) / squared);
  const resize = (value: number) => Math.max(1, Math.min(6, value + delta));
  const size = {
    width: resize(box.size.width),
    height: resize(box.size.height),
    depth: resize(box.size.depth),
  };
  if (
    size.width === box.size.width &&
    size.height === box.size.height &&
    size.depth === box.size.depth
  )
    return box;
  const previous = rotatedSize(box.size, box.rotation)!;
  const next = rotatedSize(size, box.rotation)!;
  return {
    ...box,
    size,
    origin: {
      ...box.origin,
      y:
        control.y < 0 && box.origin.y > FOUNTAIN_GRID.min.y
          ? Math.max(
              FOUNTAIN_GRID.min.y,
              box.origin.y + previous.height - next.height,
            )
          : box.origin.y,
      x: box.origin.x + (control.x < 0 ? previous.width - next.width : 0),
      z: box.origin.z + (control.z < 0 ? previous.depth - next.depth : 0),
    },
  };
}

export function removeFountainBox(
  placements: readonly FountainBox[],
  placementId: string,
): readonly FountainBox[] | null {
  const remaining = placements.filter((box) => box.placementId !== placementId);
  if (!validateFountainBuild(remaining)) return remaining;

  const pending = [...remaining].sort((a, b) => a.origin.y - b.origin.y);
  const supported: FountainBox[] = [];
  while (pending.length) {
    const index = pending.findIndex(
      (box) => canPlacePlacement(box, supported, FOUNTAIN_GRID).ok,
    );
    if (index >= 0) {
      supported.push(...pending.splice(index, 1));
      continue;
    }
    const box = pending.shift()!;
    let landed = false;
    for (let y = box.origin.y - 1; y >= FOUNTAIN_GRID.min.y; y--) {
      const candidate = { ...box, origin: { ...box.origin, y } };
      if (canPlacePlacement(candidate, supported, FOUNTAIN_GRID).ok) {
        supported.push(candidate);
        landed = true;
        break;
      }
    }
    if (!landed) return null;
  }
  const boxes = new Map(supported.map((box) => [box.placementId, box]));
  return remaining.map((box) => boxes.get(box.placementId)!);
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
