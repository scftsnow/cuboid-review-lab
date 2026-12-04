import {
  validateNetLayout,
  type NetFace,
  type NetLayout,
} from "../geometry/netLayout";
import { rectOf, type Point2, type Rect } from "../geometry/netLayoutGeometry";

export type DrawingStyle = "solid" | "dashed";
export type DrawingStroke = { from: Point2; to: Point2; style: DrawingStyle };

export function drawingBounds(): Rect {
  return { left: 0, top: 0, right: 7, bottom: 8, width: 7, height: 8 };
}

function units({ from, to }: Omit<DrawingStroke, "style">): string[] {
  const vertical = from.x === to.x;
  if (
    (!vertical && from.y !== to.y) ||
    ![from.x, from.y, to.x, to.y].every(Number.isInteger)
  )
    return [];
  const start = vertical ? from.y : from.x;
  const end = vertical ? to.y : to.x;
  const fixed = vertical ? from.x : from.y;
  if (start === end) return [];
  return Array.from(
    { length: Math.abs(end - start) },
    (_, i) =>
      (vertical ? "v" : "h") + ":" + fixed + ":" + (Math.min(start, end) + i),
  );
}

function outline(rect: Rect): readonly Point2[] {
  return [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom },
  ];
}

function edgeUnits(rect: Rect, index: number): string[] {
  const corners = outline(rect);
  return units({ from: corners[index], to: corners[(index + 1) % 4] });
}

function guideEdgeUnits(
  layout: NetLayout,
  attachmentGuideIds: readonly string[],
): Set<string> {
  const excluded = new Set<string>();
  for (const guide of attachmentGuideIds) {
    const match = /^(.*):edge:([0-3])$/.exec(guide);
    if (!match) continue;
    const face = layout.faces.find(({ id }) => id === match[1]);
    const rect = face && rectOf(face);
    if (!rect) continue;
    for (const key of edgeUnits(rect, Number(match[2]))) excluded.add(key);
  }
  return excluded;
}

type FoldableDrawing =
  | { ok: true; layout: NetLayout }
  | { ok: false; layout: NetLayout; message: string };
type DrawingResult =
  FoldableDrawing | { ok: false; layout?: never; message: string };

export type { FoldableDrawing };

export const NET_DRAWING_INSTRUCTION =
  "부족한 면의 잘린 모서리를 실선으로, 접는 선을 점선으로 그려요.";
const BAD_OUTLINE = NET_DRAWING_INSTRUCTION;
const BAD_STYLE = "맞닿는 변은 점선, 바깥쪽 변은 실선으로 그려 주세요.";

function attachedEdges(layout: NetLayout, faceId: string) {
  return validateNetLayout(layout, "partial").sharedEdges.filter(
    ({ a, b }) => a.faceId === faceId || b.faceId === faceId,
  );
}

export function attachmentGuides(
  layout: NetLayout,
  missingFaces: readonly NetFace[],
): readonly string[] {
  if (missingFaces.length !== 2) return [];
  const completed = { ...layout, faces: [...layout.faces, ...missingFaces] };
  const missingIds = new Set(missingFaces.map(({ id }) => id));
  const fixedIds = new Set(layout.faces.map(({ id }) => id));
  return [
    ...new Set(
      validateNetLayout(completed, "partial").sharedEdges.flatMap(
        ({ a, b }) => {
          const fixed = missingIds.has(a.faceId)
            ? missingIds.has(b.faceId)
              ? undefined
              : b
            : missingIds.has(b.faceId)
              ? a
              : undefined;
          return fixed && fixedIds.has(fixed.faceId)
            ? [`${fixed.faceId}:edge:${fixed.edgeIndex}`]
            : [];
        },
      ),
    ),
  ];
}

export function attachmentGuide(
  layout: NetLayout,
  missingFace: NetFace,
): string | undefined {
  const completed = { ...layout, faces: [...layout.faces, missingFace] };
  const [edge] = attachedEdges(completed, missingFace.id);
  if (!edge) return;
  const fixed = edge.a.faceId === missingFace.id ? edge.b : edge.a;
  return `${fixed.faceId}:edge:${fixed.edgeIndex}`;
}

export function hasOccupiedDrawingSpan(
  layout: NetLayout,
  attachmentGuideIds: readonly string[],
  existing: readonly DrawingStroke[],
  candidate: DrawingStroke,
): boolean {
  const excluded = guideEdgeUnits(layout, attachmentGuideIds);
  const occupied = new Set<string>();
  for (const stroke of existing) {
    for (const key of units(stroke)) occupied.add(key);
  }
  for (const face of layout.faces) {
    const rect = rectOf(face);
    if (!rect) continue;
    for (let index = 0; index < 4; index += 1) {
      for (const key of edgeUnits(rect, index)) {
        if (!excluded.has(key)) occupied.add(key);
      }
    }
  }
  return units(candidate).some((key) => occupied.has(key));
}

export function completeWorkshopDrawing(
  layout: NetLayout,
  missingFaces: readonly NetFace[],
  strokes: readonly DrawingStroke[],
): DrawingResult {
  if (
    missingFaces.length !== 2 ||
    new Set(missingFaces.map(({ id }) => id)).size !== 2 ||
    validateNetLayout(layout, "partial").issues.length > 0
  )
    return { ok: false, message: BAD_OUTLINE };
  const completed = { ...layout, faces: [...layout.faces, ...missingFaces] };
  if (!validateNetLayout(completed).ok) {
    return { ok: false, message: BAD_OUTLINE };
  }
  if (strokes.length === 0) return { ok: false, message: BAD_OUTLINE };
  const drawn = new Map<string, DrawingStyle>();
  for (const stroke of strokes) {
    if (stroke.style !== "solid" && stroke.style !== "dashed") {
      return { ok: false, message: BAD_OUTLINE };
    }
    const segments = units(stroke);
    if (!segments.length) return { ok: false, message: BAD_OUTLINE };
    for (const segment of segments) {
      if (drawn.has(segment) && drawn.get(segment) !== stroke.style) {
        return { ok: false, message: BAD_OUTLINE };
      }
      drawn.set(segment, stroke.style);
    }
  }

  const perimeter = new Set(
    missingFaces.flatMap((face) => {
      const rect = rectOf(face);
      if (!rect) return [];
      const corners = outline(rect);
      return corners.flatMap((from, i) =>
        units({ from, to: corners[(i + 1) % 4] }),
      );
    }),
  );
  const missingIds = new Set(missingFaces.map(({ id }) => id));
  const sharedEdges = validateNetLayout(completed, "partial").sharedEdges;
  const hinges = new Set(
    sharedEdges.flatMap(({ a, b, segment: [from, to] }) =>
      missingIds.has(a.faceId) || missingIds.has(b.faceId)
        ? units({ from, to })
        : [],
    ),
  );
  const missingSharedEdges = new Set(
    sharedEdges.flatMap(({ a, b, segment: [from, to] }) =>
      missingIds.has(a.faceId) && missingIds.has(b.faceId)
        ? units({ from, to })
        : [],
    ),
  );
  const required = [...perimeter].filter((segment) => !hinges.has(segment));
  if (
    [...drawn.keys()].some((segment) => !perimeter.has(segment)) ||
    required.some((segment) => !drawn.has(segment)) ||
    [...missingSharedEdges].some((segment) => !drawn.has(segment))
  ) {
    return { ok: false, message: BAD_OUTLINE };
  }

  if (
    [...drawn].some(
      ([segment, style]) =>
        style !== (hinges.has(segment) ? "dashed" : "solid"),
    )
  )
    return { ok: false, layout: completed, message: BAD_STYLE };

  return { ok: true, layout: completed };
}
