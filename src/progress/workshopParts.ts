import type { SolidDimensions } from "../geometry/solid";

export type BoxDimensions = SolidDimensions;

export const WORKSHOP_FACES = [
  "right",
  "left",
  "top",
  "bottom",
  "front",
  "back",
] as const;
export type WorkshopFace = (typeof WORKSHOP_FACES)[number];
export const MIN_WORKSHOP_STROKE_WIDTH = 0.01;
export const DEFAULT_WORKSHOP_STROKE_WIDTH = 0.04;
export const MAX_WORKSHOP_STROKE_WIDTH = 0.12;

export function isWorkshopStrokeWidth(value: unknown): value is number {
  return (
    typeof value === "number" &&
    value >= MIN_WORKSHOP_STROKE_WIDTH &&
    value <= MAX_WORKSHOP_STROKE_WIDTH
  );
}

export type WorkshopStroke = {
  color: string;
  /** Fraction of the face's shorter side. Omitted widths use the original brush. */
  width?: number;
  points: readonly { x: number; y: number }[];
};
export type WorkshopFaceDesign = {
  color: string;
  strokes: readonly WorkshopStroke[];
};
export type WorkshopFaces = Partial<Record<WorkshopFace, WorkshopFaceDesign>>;

export type WorkshopPart = {
  id: string;
  dimensions: BoxDimensions;
  faces?: WorkshopFaces;
};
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function isPoint(value: unknown): value is { x: number; y: number } {
  if (!isRecord(value)) return false;
  return (
    typeof value.x === "number" &&
    Number.isFinite(value.x) &&
    value.x >= 0 &&
    value.x <= 1 &&
    typeof value.y === "number" &&
    Number.isFinite(value.y) &&
    value.y >= 0 &&
    value.y <= 1
  );
}

function isStroke(value: unknown): value is WorkshopStroke {
  if (!isRecord(value)) return false;
  return (
    isColor(value.color) &&
    (value.width === undefined || isWorkshopStrokeWidth(value.width)) &&
    Array.isArray(value.points) &&
    value.points.every(isPoint)
  );
}

function isFaceDesign(value: unknown): value is WorkshopFaceDesign {
  if (!isRecord(value)) return false;
  return (
    isColor(value.color) &&
    Array.isArray(value.strokes) &&
    value.strokes.every(isStroke)
  );
}

function isFaceKey(value: string): value is WorkshopFace {
  return (WORKSHOP_FACES as readonly string[]).includes(value);
}

function isFaces(value: unknown): value is WorkshopFaces {
  if (!isRecord(value)) return false;
  return Object.entries(value).every(
    ([face, design]) => isFaceKey(face) && isFaceDesign(design),
  );
}

function isPart(value: unknown): value is WorkshopPart {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !isRecord(value.dimensions)) return false;
  const dimensions = value.dimensions;
  if (
    !isLength(dimensions.width) ||
    !isLength(dimensions.height) ||
    !isLength(dimensions.depth)
  )
    return false;
  return value.faces === undefined || isFaces(value.faces);
}

export function isWorkshopPart(value: unknown): value is WorkshopPart {
  return isPart(value) && value.id.length > 0;
}

export function findWorkshopPart(
  parts: readonly WorkshopPart[],
  id: string,
): WorkshopPart | null {
  return parts.find((part) => part.id === id) ?? null;
}

export function readWorkshopParts(): WorkshopPart[] {
  const stored = window.localStorage.getItem(storageKey);
  if (stored === null) return [];
  const parts: unknown = JSON.parse(stored);
  if (!Array.isArray(parts) || !parts.every(isPart))
    throw new Error("WORKSHOP_PARTS_INVALID");
  const kinds = new Set<PartKind>();
  for (const part of parts) {
    const kind = kindOf(part.dimensions);
    if (kinds.has(kind)) throw new Error("WORKSHOP_PARTS_INVALID");
    kinds.add(kind);
  }
  return parts;
}

export function createWorkshopPart(
  dimensions: BoxDimensions,
  faces?: WorkshopFaces,
): WorkshopPart[] {
  const candidate = { id: "", dimensions, faces };
  if (!isPart(candidate)) throw new Error("WORKSHOP_PART_INVALID");
  const current = readWorkshopParts();
  const next = [...current];
  const index = current.findIndex(
    (saved) => kindOf(saved.dimensions) === kindOf(dimensions),
  );
  if (index >= 0) {
    const savedFaces = faces === undefined ? current[index].faces : faces;
    next[index] = {
      id: current[index].id,
      dimensions,
      ...(savedFaces === undefined ? {} : { faces: savedFaces }),
    };
  } else {
    next.push({
      id: crypto.randomUUID(),
      dimensions,
      ...(faces === undefined ? {} : { faces }),
    });
  }
  window.localStorage.setItem(storageKey, JSON.stringify(next));
  return next;
}
