import { expect, it } from "vitest";
import { validateNetLayout } from "../../src/geometry/netLayout";
import { workshopNetDrawingCases } from "../../src/lesson/workshopNetDrawingCases";
import {
  completeWorkshopDrawing,
  drawingBounds,
  type DrawingStroke,
} from "../../src/lesson/workshopNetDrawing";

type Point = { x: number; y: number };
type Face = {
  id: string;
  origin: Point;
  size: { width: number; height: number };
  quarterTurns: 0 | 1 | 2 | 3;
};

function unitEdges(from: Point, to: Point): [Point, Point][] {
  const vertical = from.x === to.x;
  const start = vertical ? from.y : from.x;
  const end = vertical ? to.y : to.x;
  const fixed = vertical ? from.x : from.y;
  return Array.from({ length: Math.abs(end - start) }, (_, index) => {
    const position = Math.min(start, end) + index;
    return vertical
      ? [
          { x: fixed, y: position },
          { x: fixed, y: position + 1 },
        ]
      : [
          { x: position, y: fixed },
          { x: position + 1, y: fixed },
        ];
  });
}

function edgeKey([from, to]: [Point, Point]) {
  return [from, to]
    .map(({ x, y }) => `${x},${y}`)
    .sort()
    .join(":");
}

function outlineStrokes(
  layout: Parameters<typeof validateNetLayout>[0],
  faces: readonly Face[],
): DrawingStroke[] {
  const completed = { ...layout, faces: [...layout.faces, ...faces] };
  const missingIds = new Set(faces.map(({ id }) => id));
  const hinges = new Set(
    validateNetLayout(completed, "partial").sharedEdges.flatMap(
      ({ a, b, segment }) =>
        missingIds.has(a.faceId) || missingIds.has(b.faceId)
          ? unitEdges(...segment).map(edgeKey)
          : [],
    ),
  );
  const strokes = new Map<string, DrawingStroke>();

  for (const face of faces) {
    const { x, y } = face.origin;
    const { width, height } = face.size;
    const corners = [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
    for (let index = 0; index < corners.length; index += 1) {
      const from = corners[index];
      const to = corners[(index + 1) % corners.length];
      for (const [start, end] of unitEdges(from, to)) {
        const key = edgeKey([start, end]);
        const style: DrawingStroke["style"] = hinges.has(key)
          ? "dashed"
          : "solid";
        strokes.set(key, {
          from: start,
          to: end,
          style,
        });
      }
    }
  }
  return [...strokes.values()];
}

for (const kind of ["cube", "cuboid"] as const) {
  for (const [questionIndex, question] of workshopNetDrawingCases(
    kind,
  ).entries()) {
    it(`grades fixture-derived ${kind} question ${questionIndex + 1} outline`, () => {
      const strokes = outlineStrokes(question.layout, question.missingFaces);
      expect(drawingBounds()).toEqual({
        left: 0,
        top: 0,
        right: 5,
        bottom: 6,
        width: 5,
        height: 6,
      });

      const result = completeWorkshopDrawing(
        question.layout,
        question.missingFaces,
        strokes,
      );
      expect(result.ok).toBe(true);
      expect(result.layout?.faces.slice(-2)).toEqual(question.missingFaces);
      expect(strokes.some(({ style }) => style === "dashed")).toBe(true);
      expect(
        completeWorkshopDrawing(
          question.layout,
          [question.missingFaces[0]],
          strokes,
        ).ok,
      ).toBe(false);
      expect(
        completeWorkshopDrawing(question.layout, question.missingFaces, [
          ...strokes,
          {
            from: question.missingFaces[0].origin,
            to: {
              x:
                question.missingFaces[0].origin.x +
                question.missingFaces[0].size.width,
              y:
                question.missingFaces[0].origin.y +
                question.missingFaces[0].size.height,
            },
            style: "solid",
          },
        ]),
      ).toMatchObject({ ok: false });

      if (questionIndex === 1) {
        const wrongHingeStyle: DrawingStroke[] = strokes.map((stroke) =>
          stroke.style === "dashed" ? { ...stroke, style: "solid" } : stroke,
        );
        expect(
          completeWorkshopDrawing(
            question.layout,
            question.missingFaces,
            wrongHingeStyle,
          ),
        ).toMatchObject({ ok: false, layout: result.layout });
      }
    });
  }
}
