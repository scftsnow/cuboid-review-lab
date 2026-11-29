import type { FoldResult } from "../geometry/netFold";
import { validateNetLayout, type NetLayout } from "../geometry/netLayout";
import { rectOf, type Rect } from "../geometry/netLayoutGeometry";

export type NetMatchKind = "edge" | "vertex";
export type NetMatchChallenge = {
  readonly kind: NetMatchKind;
  readonly clueId: string;
  readonly answerIds: readonly string[];
};

function edgeChallenge(
  layout: NetLayout,
  fold: FoldResult,
): NetMatchChallenge | undefined {
  const hinges = new Set(
    validateNetLayout(layout).sharedEdges.flatMap(({ a, b }) => [
      `${a.faceId}:edge:${a.edgeIndex}`,
      `${b.faceId}:edge:${b.edgeIndex}`,
    ]),
  );
  for (const edge of fold.correspondence.edges) {
    const ids = edge.positions2d.map(
      ({ faceId, edgeIndex }) => `${faceId}:edge:${edgeIndex}`,
    );
    if (ids.length === 2 && ids.every((id) => !hinges.has(id))) {
      return { kind: "edge", clueId: ids[0], answerIds: [ids[1]] };
    }
  }
}

function vertexPoint(rect: Rect, index: number): string {
  const x = index === 0 || index === 3 ? rect.left : rect.right;
  const y = index < 2 ? rect.top : rect.bottom;
  return `${x},${y}`;
}

function vertexChallenge(
  layout: NetLayout,
  fold: FoldResult,
): NetMatchChallenge | undefined {
  const rects = new Map(layout.faces.map((face) => [face.id, rectOf(face)]));
  for (const vertex of fold.correspondence.vertices) {
    const positions = new Map<string, string>();
    for (const { faceId, vertexIndex } of vertex.positions2d) {
      const rect = rects.get(faceId);
      if (rect)
        positions.set(
          vertexPoint(rect, vertexIndex),
          `${faceId}:vertex:${vertexIndex}`,
        );
    }
    if (positions.size === 3) {
      const [clueId, ...answerIds] = positions.values();
      return { kind: "vertex", clueId, answerIds };
    }
  }
}

export function buildNetMatchChallenges(
  layout: NetLayout,
  fold: FoldResult,
): readonly NetMatchChallenge[] {
  if (!fold.ok) return [];
  const edge = edgeChallenge(layout, fold);
  const vertex = vertexChallenge(layout, fold);
  return edge && vertex ? [edge, vertex] : [];
}
