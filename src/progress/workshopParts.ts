import type { SolidDimensions } from "../geometry/solid";

export type BoxDimensions = SolidDimensions;
export type WorkshopPart = { id: string; dimensions: BoxDimensions };
export type PartKind = "cube" | "cuboid";

const storageKey = "boxcraft.workshop.parts.v1";
export const MIN_LENGTH = 1;
export const MAX_LENGTH = 6;

export function kindOf({ width, height, depth }: BoxDimensions): PartKind {
  return width === height && height === depth ? "cube" : "cuboid";
}

function isLength(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_LENGTH &&
    value <= MAX_LENGTH
  );
}

function isPart(value: unknown): value is WorkshopPart {
  if (
    !value ||
    typeof value !== "object" ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    !("dimensions" in value)
  )
    return false;
  const dims = value.dimensions;
  if (!dims || typeof dims !== "object") return false;
  return (
    "width" in dims &&
    isLength(dims.width) &&
    "height" in dims &&
    isLength(dims.height) &&
    "depth" in dims &&
    isLength(dims.depth)
  );
}

export function readWorkshopParts(): WorkshopPart[] {
  const stored = window.localStorage.getItem(storageKey);
  if (stored === null) return [];
  const parts: unknown = JSON.parse(stored);
  if (!Array.isArray(parts) || !parts.every(isPart))
    throw new Error("WORKSHOP_PARTS_INVALID");
  return parts;
}

export function createWorkshopPart(dimensions: BoxDimensions): WorkshopPart[] {
  const part = { id: crypto.randomUUID(), dimensions };
  if (!isPart(part)) throw new Error("WORKSHOP_PART_INVALID");
  const current = readWorkshopParts();
  if (
    current.some((saved) => kindOf(saved.dimensions) === kindOf(dimensions))
  ) {
    return current;
  }
  const next = [...current, part];
  window.localStorage.setItem(storageKey, JSON.stringify(next));
  return next;
}
