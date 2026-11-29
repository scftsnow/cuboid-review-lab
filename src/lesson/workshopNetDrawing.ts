import { gradeNet } from "../geometry/netGrade";
import {
  validateNetLayout,
  type NetFace,
  type NetLayout,
} from "../geometry/netLayout";
import { rectOf, type Point2, type Rect } from "../geometry/netLayoutGeometry";

export type DrawingStyle = "solid" | "dashed";
export type DrawingStroke = { from: Point2; to: Point2; style: DrawingStyle };

export function drawingBounds(layout: NetLayout, size: NetFace["size"]): Rect {
  const faces = layout.faces.map(rectOf).filter((rect) => rect !== null);
  const margin = Math.max(size.width, size.height);
  const left = Math.min(...faces.map((face) => face.left)) - margin;
  const top = Math.min(...faces.map((face) => face.top)) - margin;
  const right = Math.max(...faces.map((face) => face.right)) + margin;
  const bottom = Math.max(...faces.map((face) => face.bottom)) + margin;
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

function units({ from, to }: Omit<DrawingStroke, "style">): string[] {
  const vertical = from.x === to.x;
  if (!vertical && from.y !== to.y) return [];
  const start = vertical ? from.y : from.x;
  const end = vertical ? to.y : to.x;
  const fixed = vertical ? from.x : from.y;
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

type FoldableDrawing =
  | { ok: true; layout: NetLayout }
  | { ok: false; layout: NetLayout; message: string };
type DrawingResult =
  FoldableDrawing | { ok: false; layout?: never; message: string };

export type { FoldableDrawing };

const BAD_OUTLINE = "안내 점선에 이어 빠진 면의 바깥쪽을 실선으로 그려 주세요.";
const BAD_STYLE = "맞닿는 변은 점선, 바깥쪽 변은 실선으로 그려 주세요.";

function attachedEdges(layout: NetLayout, faceId: string) {
  return validateNetLayout(layout, "partial").sharedEdges.filter(
    ({ a, b }) => a.faceId === faceId || b.faceId === faceId,
  );
}

export function attachmentGuides(
  layout: NetLayout,
  missingFace: NetFace,
): ReadonlySet<string> {
  const guides = new Set<string>();
  const { width, height } = missingFace.size;
  const orientations = width === height ? ([0] as const) : ([0, 1] as const);
  for (const quarterTurns of orientations) {
    const w = quarterTurns === 0 ? width : height;
    const h = quarterTurns === 0 ? height : width;
    const tried = new Set<string>();
    for (const existing of layout.faces) {
      const rect = rectOf(existing);
      if (!rect) continue;
      const origins = [
        { x: rect.left - w, y: rect.top },
        { x: rect.right, y: rect.top },
        { x: rect.left, y: rect.top - h },
        { x: rect.left, y: rect.bottom },
      ];
      for (const origin of origins) {
        const key = `${origin.x},${origin.y}`;
        if (tried.has(key)) continue;
        tried.add(key);
        const face = { ...missingFace, origin, quarterTurns };
        const candidate = { ...layout, faces: [...layout.faces, face] };
        const grade = gradeNet(candidate, layout, "complete");
        if (!grade.ok || !grade.closed) continue;
        for (const { a, b } of attachedEdges(candidate, face.id)) {
          const fixed = a.faceId === face.id ? b : a;
          guides.add(`${fixed.faceId}:edge:${fixed.edgeIndex}`);
        }
      }
    }
  }
  return guides;
}

export function completeWorkshopDrawing(
  layout: NetLayout,
  missingFace: NetFace,
  strokes: readonly DrawingStroke[],
): DrawingResult {
  if (strokes.length === 0) return { ok: false, message: BAD_OUTLINE };
  const drawn = new Map<string, DrawingStyle>();
  for (const stroke of strokes) {
    const segments = units(stroke);
    if (!segments.length) return { ok: false, message: BAD_OUTLINE };
    segments.forEach((segment) => drawn.set(segment, stroke.style));
  }

  const points = strokes.flatMap(({ from, to }) => [from, to]);
  const left = Math.min(...points.map(({ x }) => x));
  const top = Math.min(...points.map(({ y }) => y));
  const right = Math.max(...points.map(({ x }) => x));
  const bottom = Math.max(...points.map(({ y }) => y));
  const width = right - left;
  const height = bottom - top;
  const size = missingFace.size;
  const sameOrientation = width === size.width && height === size.height;
  if (!sameOrientation && (width !== size.height || height !== size.width))
    return { ok: false, message: BAD_OUTLINE };

  const corners = outline({ left, top, right, bottom, width, height });
  const perimeter = corners.flatMap((from, i) =>
    units({ from, to: corners[(i + 1) % 4] }),
  );
  const face: NetFace = {
    ...missingFace,
    origin: { x: left, y: top },
    quarterTurns: sameOrientation ? 0 : 1,
  };
  const completed = { ...layout, faces: [...layout.faces, face] };
  const hinges = new Set(
    attachedEdges(completed, face.id).flatMap(({ segment: [from, to] }) =>
      units({ from, to }),
    ),
  );
  const outlineSegments = new Set(perimeter);
  if (
    [...drawn.keys()].some((segment) => !outlineSegments.has(segment)) ||
    perimeter.some((segment) => !hinges.has(segment) && !drawn.has(segment))
  ) {
    return { ok: false, message: BAD_OUTLINE };
  }

  const grade = gradeNet(completed, layout, "complete");
  if (!grade.ok || !grade.closed)
    return {
      ok: false,
      layout: completed,
      message:
        "이 위치에서는 입체가 닫히지 않아요. 면을 붙일 다른 위치를 찾아보세요.",
    };

  if (
    [...drawn].some(
      ([segment, style]) =>
        style !== (hinges.has(segment) ? "dashed" : "solid"),
    )
  )
    return { ok: false, layout: completed, message: BAD_STYLE };

  return { ok: true, layout: completed };
}
