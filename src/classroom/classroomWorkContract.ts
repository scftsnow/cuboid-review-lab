import { parseFaces, type ClassroomWorkFaces } from "./classroomWorkFaces";

export const CLASSROOM_WORK_BODY_LIMIT = 512 * 1024;
export const CLASSROOM_WORK_TITLE_LIMIT = 40;
export const CLASSROOM_WORK_ROUTES = {
  register: "work-register",
  update: "work-update",
  list: "work-list",
  detail: "work-detail",
  delete: "work-delete",
} as const;
type UnknownRecord = Record<string, unknown>;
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
  size?: ClassroomWorkPartSnapshot["dimensions"];
  faces?: ClassroomWorkFaces;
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
  canEdit?: boolean;
};
export type ClassroomWorkDeleteResponse = { deleted: true };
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
function parseDimensions(value: unknown) {
  if (!isRecord(value)) return null;
  const { width, height, depth } = value;
  return isDimension(width) && isDimension(height) && isDimension(depth)
    ? { width, height, depth }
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
function parseSnapshots(value: unknown): ClassroomWorkPartSnapshot[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const parts: ClassroomWorkPartSnapshot[] = [];
  const ids = new Set<string>();
  for (const candidate of value) {
    if (!isRecord(candidate) || !isText(candidate.id) || ids.has(candidate.id))
      return null;
    const size = parseDimensions(candidate.dimensions);
    if (!size) return null;
    const faces = parseFaces(candidate.faces);
    if (faces === null) return null;
    ids.add(candidate.id);
    parts.push({
      id: candidate.id,
      dimensions: size,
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
    const size = parseDimensions(candidate.size);
    const faces = parseFaces(candidate.faces);
    if (
      typeof partId !== "string" ||
      !partIds.has(partId) ||
      !isRecord(position) ||
      !isInteger(position.x) ||
      !isInteger(position.y) ||
      !isInteger(position.z) ||
      (candidate.size !== undefined && size === null) ||
      faces === null ||
      (rotation !== 0 && rotation !== 1 && rotation !== 2 && rotation !== 3)
    )
      return null;
    ids.add(candidate.id);
    placements.push({
      id: candidate.id,
      partId,
      position: { x: position.x, y: position.y, z: position.z },
      rotation,
      ...(size ? { size } : {}),
      ...(candidate.faces !== undefined ? { faces } : {}),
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
  return { title, parts, placements };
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
  return placements === null
    ? null
    : {
        ...summary,
        parts,
        placements,
        ...(value.canEdit === true && { canEdit: true }),
      };
}
export function classroomWorkErrorStatus(code: ClassroomWorkErrorCode): number {
  if (code === "CLASSROOM_FORBIDDEN") return 401;
  if (code === "PAYLOAD_TOO_LARGE") return 413;
  if (code === "WORK_STORAGE_FAILED") return 500;
  return 400;
}
