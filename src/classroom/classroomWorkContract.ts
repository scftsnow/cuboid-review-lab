export const CLASSROOM_WORK_BODY_LIMIT = 512 * 1024;
export const CLASSROOM_WORK_TITLE_LIMIT = 40;
export const CLASSROOM_WORK_ROUTES = {
  register: "work-register",
  list: "work-list",
  detail: "work-detail",
} as const;
type UnknownRecord = Record<string, unknown>;
type ClassroomWorkFace = "right" | "left" | "top" | "bottom" | "front" | "back";
type ClassroomWorkFaces = Partial<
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
export type ClassroomWorkPartSnapshot = {
  id: string;
  dimensions: { width: number; height: number; depth: number };
  faces?: ClassroomWorkFaces;
};
export type ClassroomWorkPlacement = {
  id: string;
  partId: string;
  position: { x: number; y: number; z: number };
  rotation: 0 | 1 | 2 | 3;
};
export type ClassroomWorkRegistration = {
  title: string;
  parts: readonly ClassroomWorkPartSnapshot[];
  placements: readonly ClassroomWorkPlacement[];
};
export type ClassroomWorkSummary = {
  workId: string;
  title: string;
  authorName: string;
};
export type ClassroomWorkDetail = ClassroomWorkSummary & {
  parts: readonly ClassroomWorkPartSnapshot[];
  placements: readonly ClassroomWorkPlacement[];
};
export type ClassroomWorkListResponse = {
  works: readonly ClassroomWorkSummary[];
};
export type ClassroomWorkErrorCode =
  | "INVALID_TITLE"
  | "INVALID_PARTS"
  | "INVALID_PLACEMENTS"
  | "UNKNOWN_PART"
  | "AUTHOR_NAME_FORBIDDEN"
  | "CLASSROOM_FORBIDDEN"
  | "PAYLOAD_TOO_LARGE"
  | "WORK_STORAGE_FAILED";
const faceKeys = ["right", "left", "top", "bottom", "front", "back"] as const;
const segments = new Intl.Segmenter("ko");
function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}
function isDimension(value: unknown): value is number {
  return isInteger(value) && value >= 1 && value <= 6;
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
export function normalizeClassroomWorkTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.normalize("NFC").trim();
  const length = [...segments.segment(normalized)].length;
  return length === 0 || length > CLASSROOM_WORK_TITLE_LIMIT
    ? null
    : normalized;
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
function parseFaces(value: unknown): ClassroomWorkFaces | null {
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
function parseSnapshots(value: unknown): ClassroomWorkPartSnapshot[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const parts: ClassroomWorkPartSnapshot[] = [];
  const ids = new Set<string>();
  for (const candidate of value) {
    if (!isRecord(candidate) || !isText(candidate.id) || ids.has(candidate.id))
      return null;
    const size = candidate.dimensions;
    if (
      !isRecord(size) ||
      !isDimension(size.width) ||
      !isDimension(size.height) ||
      !isDimension(size.depth)
    )
      return null;
    const faces = parseFaces(candidate.faces);
    if (faces === null) return null;
    ids.add(candidate.id);
    parts.push({
      id: candidate.id,
      dimensions: { width: size.width, height: size.height, depth: size.depth },
      ...(Object.keys(faces).length === 0 ? {} : { faces }),
    });
  }
  return parts;
}
function parsePlacements(
  value: unknown,
  partIds: ReadonlySet<string>,
): ClassroomWorkPlacement[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const placements: ClassroomWorkPlacement[] = [];
  const ids = new Set<string>();
  for (const candidate of value) {
    if (!isRecord(candidate) || !isText(candidate.id) || ids.has(candidate.id))
      return null;
    const partId = candidate.partId;
    const position = candidate.position;
    const rotation = candidate.rotation;
    if (
      typeof partId !== "string" ||
      !partIds.has(partId) ||
      !isRecord(position) ||
      !isInteger(position.x) ||
      !isInteger(position.y) ||
      !isInteger(position.z) ||
      (rotation !== 0 && rotation !== 1 && rotation !== 2 && rotation !== 3)
    )
      return null;
    ids.add(candidate.id);
    placements.push({
      id: candidate.id,
      partId,
      position: { x: position.x, y: position.y, z: position.z },
      rotation,
    });
  }
  return placements;
}
export function parseRegisterClassroomWorkRequest(
  value: unknown,
): ClassroomWorkRegistration | null {
  if (!isRecord(value) || Object.hasOwn(value, "authorName")) return null;
  const title = normalizeClassroomWorkTitle(value.title);
  const parts = parseSnapshots(value.parts);
  if (title === null || parts === null) return null;
  const partIds = new Set(parts.map(({ id }) => id));
  const placements = parsePlacements(value.placements, partIds);
  if (placements === null) return null;
  const usedBoxes = new Set(placements.map(({ partId }) => partId)).size;
  return usedBoxes === placements.length ? { title, parts, placements } : null;
}
function parseSummary(value: unknown): ClassroomWorkSummary | null {
  if (!isRecord(value)) return null;
  const { workId, title, authorName } = value;
  return isText(workId) && isText(title) && isText(authorName)
    ? { workId, title, authorName }
    : null;
}
export function parseClassroomWorkListResponse(
  value: unknown,
): ClassroomWorkListResponse | null {
  if (!isRecord(value) || !Array.isArray(value.works)) return null;
  const works: ClassroomWorkSummary[] = [];
  for (const candidate of value.works) {
    const work = parseSummary(candidate);
    if (work === null) return null;
    works.push(work);
  }
  return { works };
}
export function parseClassroomWorkDetailResponse(
  value: unknown,
): ClassroomWorkDetail | null {
  if (!isRecord(value)) return null;
  const summary = parseSummary(value);
  const parts = parseSnapshots(value.parts);
  if (summary === null || parts === null) return null;
  const placements = parsePlacements(
    value.placements,
    new Set(parts.map(({ id }) => id)),
  );
  return placements === null ? null : { ...summary, parts, placements };
}
export function classroomWorkErrorStatus(code: ClassroomWorkErrorCode): number {
  if (code === "CLASSROOM_FORBIDDEN") return 401;
  if (code === "PAYLOAD_TOO_LARGE") return 413;
  if (code === "WORK_STORAGE_FAILED") return 500;
  return 400;
}
