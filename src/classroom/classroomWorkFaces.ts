type UnknownRecord = Record<string, unknown>;
type ClassroomWorkFace = "right" | "left" | "top" | "bottom" | "front" | "back";
export type ClassroomWorkFaces = Partial<
  Record<
    ClassroomWorkFace,
    {
      color: string;
      strokes: readonly {
        color: string;
        points: readonly { x: number; y: number }[];
      }[];
    }
  >
>;
const faceKeys = ["right", "left", "top", "bottom", "front", "back"] as const;
function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}
function unit(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
    ? value
    : null;
}
function parsePoint(value: unknown): { x: number; y: number } | null {
  if (!isRecord(value)) return null;
  const x = unit(value.x);
  const y = unit(value.y);
  return x === null || y === null ? null : { x, y };
}
function parseStroke(value: unknown) {
  if (!isRecord(value) || !isColor(value.color) || !Array.isArray(value.points))
    return null;
  const points: { x: number; y: number }[] = [];
  for (const candidate of value.points) {
    const point = parsePoint(candidate);
    if (point === null) return null;
    points.push(point);
  }
  return { color: value.color, points };
}
function parseFaceDesign(value: unknown) {
  if (
    !isRecord(value) ||
    !isColor(value.color) ||
    !Array.isArray(value.strokes)
  )
    return null;
  const strokes: NonNullable<ReturnType<typeof parseStroke>>[] = [];
  for (const candidate of value.strokes) {
    const stroke = parseStroke(candidate);
    if (stroke === null) return null;
    strokes.push(stroke);
  }
  return { color: value.color, strokes };
}
export function parseFaces(value: unknown): ClassroomWorkFaces | null {
  if (value === undefined) return {};
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (face) => !(faceKeys as readonly string[]).includes(face),
    )
  )
    return null;
  const faces: UnknownRecord = {};
  for (const [face, design] of Object.entries(value)) {
    const parsed = parseFaceDesign(design);
    if (parsed === null) return null;
    faces[face] = parsed;
  }
  return faces as ClassroomWorkFaces;
}
