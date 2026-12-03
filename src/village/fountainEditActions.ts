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
import {
  FOUNTAIN_RESIZE_AXES,
  type FountainDimension,
  type FountainResizeAxis,
  type FountainDrop,
  type FountainHit,
  type FountainPreview,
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
  return pendingFountainBox(box, placements);
}

export function copyFountainBox(
  box: FountainBox,
  placements: readonly FountainBox[],
) {
  return pendingFountainBox(
    {
      ...box,
      placementId: crypto.randomUUID(),
      origin: { ...box.origin, y: 0 },
    },
    placements,
  );
}

function pendingFountainBox(
  box: FountainBox,
  placements: readonly FountainBox[],
) {
  const size = rotatedSize(box.size, box.rotation)!;
  const rows = FOUNTAIN_GRID.max.z - size.depth + 2;
  const columns = FOUNTAIN_GRID.max.x - size.width + 2;
  const origins = Array.from({ length: rows * columns }, (_, index) => ({
    x: index % columns,
    y: 0,
    z: Math.floor(index / columns),
  })).sort(
    (a, b) =>
      Math.hypot(a.x - box.origin.x, a.z - box.origin.z) -
      Math.hypot(b.x - box.origin.x, b.z - box.origin.z),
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

export function chooseFountainResizeAxis(
  axes: NonNullable<FountainHit["resize"]>["axes"],
  dx: number,
  dy: number,
): FountainResizeAxis | null {
  let best: FountainResizeAxis | null = null;
  let alignment = 0;
  for (const axis of FOUNTAIN_RESIZE_AXES) {
    const { x, y } = axes[axis];
    const length = Math.hypot(x, y);
    if (length < 3) continue;
    const score = Math.abs(dx * x + dy * y) / length;
    if (score > alignment) {
      alignment = score;
      best = axis;
    }
  }
  return best;
}

export function boxResizeDimension(
  box: FountainBox,
  axis: FountainResizeAxis,
): FountainDimension {
  if (axis === "y") return "height";
  return (axis === "x") === (box.rotation % 2 === 0) ? "width" : "depth";
}

export function boxAfterResize(
  box: FountainBox,
  control: NonNullable<FountainHit["resize"]>,
  axis: FountainResizeAxis,
  dx: number,
  dy: number,
): FountainBox {
  const { x, y } = control.axes[axis];
  const length = Math.hypot(x, y);
  if (length < 3) return box;
  const delta = Math.round((dx * x + dy * y) / (length * Math.max(length, 14)));
  const dimension = boxResizeDimension(box, axis);
  const value = Math.max(1, Math.min(6, box.size[dimension] + delta));
  const shift = box.size[dimension] - value;
  if (!shift) return box;

  const origin = { ...box.origin };
  if (control[axis] < 0) {
    if (axis !== "y") origin[axis] += shift;
    else if (origin.y > FOUNTAIN_GRID.min.y)
      origin.y = Math.max(FOUNTAIN_GRID.min.y, origin.y + shift);
  }
  return { ...box, size: { ...box.size, [dimension]: value }, origin };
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
