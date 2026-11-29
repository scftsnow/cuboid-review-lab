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

type DrawingResult =
  { ok: true; layout: NetLayout } | { ok: false; message: string };

const BAD_OUTLINE = "알맞은 크기의 직사각형을 네 변으로 이어 그려 주세요.";
const BAD_STYLE = "맞닿는 변은 점선, 바깥쪽 변은 실선으로 그려 주세요.";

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
  if (
    drawn.size !== perimeter.length ||
    !perimeter.every((segment) => drawn.has(segment))
  )
    return { ok: false, message: BAD_OUTLINE };

  const face: NetFace = {
    ...missingFace,
    origin: { x: left, y: top },
    quarterTurns: sameOrientation ? 0 : 1,
  };
  const completed = { ...layout, faces: [...layout.faces, face] };
  const grade = gradeNet(completed, layout, "complete");
  if (!grade.ok || !grade.closed)
    return {
      ok: false,
      message:
        "이 위치에서는 입체가 닫히지 않아요. 면을 붙일 다른 위치를 찾아보세요.",
    };

  const hinges = new Set(
    validateNetLayout(completed)
      .sharedEdges.filter(
        ({ a, b }) => a.faceId === face.id || b.faceId === face.id,
      )
      .flatMap(({ segment: [from, to] }) => units({ from, to })),
  );
  if (
    !perimeter.every(
      (segment) =>
        drawn.get(segment) === (hinges.has(segment) ? "dashed" : "solid"),
    )
  )
    return { ok: false, message: BAD_STYLE };

  return { ok: true, layout: completed };
}
