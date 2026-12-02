import { expect, it } from "vitest";
import { foldNetLayout } from "../../src/geometry/netFold";
import { evaluateNetHinges } from "../../src/geometry/netHingePose";
import type { NetLayout } from "../../src/geometry/netLayout";
import { rectOf } from "../../src/geometry/netLayoutGeometry";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import { buildNetMatchChallenges } from "../../src/lesson/workshopNetMatch";
import { workshopNetDrawingCases } from "../../src/lesson/workshopNetDrawingCases";
import { foldPoseCenter } from "../../src/scene/foldPoseCenter";

function footprint(layout: NetLayout): string {
  const cells = layout.faces.flatMap((face) => {
    const rect = rectOf(face)!;
    return Array.from({ length: rect.width * rect.height }, (_, i) => [
      rect.left + (i % rect.width),
      rect.top + Math.floor(i / rect.width),
    ]);
  });
  return [false, true]
    .flatMap((swap) =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) => {
          const points = cells.map(([x, y]) =>
            swap ? [y * sx, x * sy] : [x * sx, y * sy],
          );
          const left = Math.min(...points.map(([x]) => x));
          const top = Math.min(...points.map(([, y]) => y));
          return points
            .map(([x, y]) => `${x - left},${y - top}`)
            .sort()
            .join(";");
        }),
      ),
    )
    .sort()[0];
}

for (const kind of ["cube", "cuboid"] as const) {
  it(`${kind} classifies valid, overlapping and subtly misaligned nets`, () => {
    const { observe, classify, draw } = workshopNetCases(kind);
    const completed = {
      ...draw.layout,
      faces: [...draw.layout.faces, draw.missingFace],
    };
    const subtlyMisaligned = {
      ...classify[1],
      faces: classify[1].faces.map((face, index) =>
        index === 0
          ? { ...face, origin: { ...face.origin, x: face.origin.x + 0.01 } }
          : face,
      ),
    };
    const classificationCases = [
      classify[0],
      classify[1],
      classify[2],
      subtlyMisaligned,
    ];
    const classification = classificationCases.map((layout) =>
      foldNetLayout(layout),
    );

    expect(classification.map(({ ok }) => ok)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(classification[2].reasons.map(({ code }) => code)).toContain(
      "FACE_OVERLAP_3D",
    );
    expect(classification[3].reasons).not.toHaveLength(0);
    expect(foldNetLayout(completed).ok).toBe(true);
    expect(
      new Set([...observe, ...classify, completed].map(footprint)).size,
    ).toBe(8);
  });

  it(`${kind} drawing prompts complete to two distinct nets`, () => {
    const drawingCompletions = workshopNetDrawingCases(kind).map(
      ({ layout, missingFaces }) => ({
        ...layout,
        faces: [...layout.faces, ...missingFaces],
      }),
    );
    expect(
      drawingCompletions.map((layout) => foldNetLayout(layout).ok),
    ).toEqual([true, true]);
    expect(new Set(drawingCompletions.map(footprint)).size).toBe(2);
  });

  it(`${kind} provides four distinct correspondence nets with valid answers`, () => {
    const { match, correspond } = workshopNetCases(kind);
    const nets = correspond.map(({ layout }) => layout);
    expect(new Set(nets.map(footprint)).size).toBe(4);
    for (const layout of nets) {
      const fold = foldNetLayout(layout);
      expect(fold.ok).toBe(true);
      expect(fold.correspondence.edges.length).toBeGreaterThan(0);
      expect(fold.correspondence.vertices.length).toBeGreaterThan(0);
    }
    expect(correspond.map(({ kind: matchKind }) => matchKind)).toEqual([
      "edge",
      "edge",
      "vertex",
      "vertex",
    ]);
    const matchFold = foldNetLayout(match);
    const challenges = buildNetMatchChallenges(match, matchFold);
    expect(
      challenges.map(({ kind: challengeKind, answerIds }) => [
        challengeKind,
        answerIds.length,
      ]),
    ).toEqual([
      ["edge", 1],
      ["vertex", 2],
    ]);
    const [edge, vertex] = challenges;
    expect(
      matchFold.correspondence.edges.some(({ positions2d }) => {
        const ids = positions2d.map(
          ({ faceId, edgeIndex }) => `${faceId}:edge:${edgeIndex}`,
        );
        return [edge.clueId, ...edge.answerIds].every((id) => ids.includes(id));
      }),
    ).toBe(true);
    expect(
      matchFold.correspondence.vertices.some(({ positions2d }) => {
        const ids = positions2d.map(
          ({ faceId, vertexIndex }) => `${faceId}:vertex:${vertexIndex}`,
        );
        return [vertex.clueId, ...vertex.answerIds].every((id) =>
          ids.includes(id),
        );
      }),
    ).toBe(true);
  });

  it(`${kind} rotates around the center of its current folding pose`, () => {
    const layout = workshopNetCases(kind).observe[1];
    const fold = foldNetLayout(layout);
    const centers = [0, 0.5, 1].map((progress) => {
      const pose = evaluateNetHinges(layout, fold, progress);
      const center = foldPoseCenter(pose);
      const points = [...pose.values()].flat();
      for (const [index, axis] of ["x", "y", "z"].entries()) {
        const coordinate = axis as "x" | "y" | "z";
        const values = points.map(
          (point) =>
            point[coordinate] * (axis === "y" ? -1 : 1) - center[index],
        );
        expect(Math.min(...values) + Math.max(...values)).toBeCloseTo(0);
      }
      return center;
    });
    expect(centers[0]).not.toEqual(centers[2]);
  });
}
