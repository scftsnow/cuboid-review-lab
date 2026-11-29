import { expect, it } from "vitest";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import {
  completeWorkshopDrawing,
  type DrawingStroke,
} from "../../src/lesson/workshopNetDrawing";

for (const kind of ["cube", "cuboid"] as const) {
  it(`accepts four different ways to complete the ${kind} net`, () => {
    const { layout, missingFace } = workshopNetCases(kind).draw;
    const options =
      kind === "cube"
        ? [
            [2, 0, 1, 1],
            [2, 1, 1, 1],
            [2, 2, 1, 1],
            [2, 3, 1, 1],
          ]
        : [
            [5, 0, 4, 3],
            [5, 3, 3, 4],
            [5, 7, 4, 3],
            [5, 10, 3, 4],
          ];
    for (const [x, y, width, height] of options) {
      const corners = [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ];
      const strokes = corners.map((from, index): DrawingStroke => ({
        from,
        to: corners[(index + 1) % 4],
        style: index === 3 ? "dashed" : "solid",
      }));
      const result = completeWorkshopDrawing(layout, missingFace, strokes);
      expect(result.ok).toBe(true);
      if (result.ok)
        expect(result.layout.faces.at(-1)?.origin).toEqual({ x, y });

      const allSolid = strokes.map((stroke): DrawingStroke => ({
        ...stroke,
        style: "solid",
      }));
      expect(completeWorkshopDrawing(layout, missingFace, allSolid).ok).toBe(
        false,
      );
    }
  });
}
