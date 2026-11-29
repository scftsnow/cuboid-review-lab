import { expect, it } from "vitest";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import {
  attachmentGuide,
  completeWorkshopDrawing,
  type DrawingStroke,
} from "../../src/lesson/workshopNetDrawing";

for (const kind of ["cube", "cuboid"] as const) {
  it(`accepts only the marked placement when completing the ${kind} net`, () => {
    const { layout, missingFace } = workshopNetCases(kind).draw;
    expect(attachmentGuide(layout, missingFace)).toBe("F3:edge:1");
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
      const outlineOnly = strokes.filter((stroke) => stroke.style === "solid");
      if (y !== missingFace.origin.y) {
        expect(result).toMatchObject({ ok: false });
        expect(
          completeWorkshopDrawing(layout, missingFace, outlineOnly),
        ).toEqual(result);
        continue;
      }
      expect(result.ok).toBe(true);
      expect(result.layout?.faces.at(-1)).toEqual(missingFace);
      expect(completeWorkshopDrawing(layout, missingFace, outlineOnly)).toEqual(
        result,
      );
      expect(
        completeWorkshopDrawing(layout, missingFace, outlineOnly.slice(1)).ok,
      ).toBe(false);

      const allSolid = strokes.map((stroke): DrawingStroke => ({
        ...stroke,
        style: "solid",
      }));
      expect(
        completeWorkshopDrawing(layout, missingFace, allSolid),
      ).toMatchObject({
        ok: false,
        layout: result.layout,
      });
    }
  });
}
