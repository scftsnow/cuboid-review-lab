import { expect, it } from "vitest";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import {
  completeWorkshopDrawing,
  type DrawingStroke,
} from "../../src/lesson/workshopNetDrawing";

for (const kind of ["cube", "cuboid"] as const) {
  it(`accepts two different ways to complete the ${kind} net`, () => {
    const { layout, missingFace } = workshopNetCases(kind).draw;
    const { width, height } = missingFace.size;
    const options =
      kind === "cube"
        ? [
            { x: 1, y: 3, hinge: 0 },
            { x: 3, y: 1, hinge: 3 },
          ]
        : [
            { x: 3, y: 10, hinge: 0 },
            { x: 8, y: 3, hinge: 3 },
          ];
    for (const { x, y, hinge } of options) {
      const corners = [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ];
      const strokes = corners.map((from, index): DrawingStroke => ({
        from,
        to: corners[(index + 1) % 4],
        style: index === hinge ? "dashed" : "solid",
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
