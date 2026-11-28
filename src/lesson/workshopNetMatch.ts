import type { FoldResult } from "../geometry/netFold";
import type { NetFace, NetLayout } from "../geometry/netLayout";
import { facesTouchAlongFullEdge } from "../geometry/netLayout";
import { rectOf } from "../geometry/netLayoutGeometry";

export type NetMatchKind = "edge" | "vertex" | "face";
export type NetMatchChallenge = {
  readonly kind: NetMatchKind;
  readonly clueId: string;
  readonly answerIds: readonly string[];
};

type MatchCandidate = NetMatchChallenge & { readonly sortKey: string };
type PlanarPoint = { readonly x: number; readonly y: number };
type FoldFaceMap = ReadonlyMap<string, NetFace>;

const INDEXES = [0, 1, 2, 3] as const;
const compareText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;
const pairKey = (a: string, b: string): string =>
  a < b ? a + "|" + b : b + "|" + a;
const edgePartId = (faceId: string, index: number): string =>
  faceId + ":edge:" + index;
const vertexPartId = (faceId: string, index: number): string =>
  faceId + ":vertex:" + index;
const pointKey = (point: PlanarPoint): string => point.x + ":" + point.y;
const sortedUnique = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort(compareText);

function vertexPointOf(face: NetFace, index: number): PlanarPoint | null {
  const rect = rectOf(face);
  if (rect === null) return null;
  const points: readonly PlanarPoint[] = [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom },
  ];
  return points[index] ?? null;
}

function foldedFaceMap(layout: NetLayout, fold: FoldResult): FoldFaceMap {
  const folded = new Set(fold.correspondence.faces.map((face) => face.faceId));
  return new Map(
    layout.faces
      .filter((face) => folded.has(face.id))
      .map((face) => [face.id, face] as const),
  );
}

function hingeKeys(layout: NetLayout): ReadonlySet<string> {
  const keys = new Set<string>();
  for (let i = 0; i < layout.faces.length; i += 1) {
    for (let j = i + 1; j < layout.faces.length; j += 1) {
      const left = layout.faces[i];
      const right = layout.faces[j];
      if (facesTouchAlongFullEdge(left, right).length > 0) {
        keys.add(pairKey(left.id, right.id));
      }
    }
  }
  return keys;
}

function uniquePositions<T extends { readonly partId: string }>(
  positions: readonly T[],
): readonly T[] {
  return [
    ...new Map(
      positions.map((position) => [position.partId, position]),
    ).values(),
  ].sort((a, b) => compareText(a.partId, b.partId));
}

const firstCandidate = (
  candidates: readonly MatchCandidate[],
): MatchCandidate | null =>
  [...candidates].sort((a, b) => compareText(a.sortKey, b.sortKey))[0] ?? null;

const toChallenge = (candidate: MatchCandidate): NetMatchChallenge => ({
  kind: candidate.kind,
  clueId: candidate.clueId,
  answerIds: candidate.answerIds,
});

function edgeCandidates(
  fold: FoldResult,
  faces: FoldFaceMap,
  hinges: ReadonlySet<string>,
): readonly MatchCandidate[] {
  const candidates: MatchCandidate[] = [];
  for (const group of fold.correspondence.edges) {
    const positions = uniquePositions(
      group.positions2d.flatMap((position) => {
        const index = position.edgeIndex as 0 | 1 | 2 | 3;
        if (!faces.has(position.faceId) || !INDEXES.includes(index)) return [];
        return [
          {
            faceId: position.faceId,
            index,
            partId: edgePartId(position.faceId, index),
          },
        ];
      }),
    );
    for (const clue of positions) {
      const answerIds = sortedUnique(
        positions
          .filter(
            (position) =>
              position.faceId !== clue.faceId &&
              !hinges.has(pairKey(clue.faceId, position.faceId)),
          )
          .map((position) => position.partId),
      );
      if (answerIds.length === 0) continue;
      candidates.push({
        kind: "edge",
        clueId: clue.partId,
        answerIds,
        sortKey:
          group.foldedEdgeId + "|" + clue.partId + "|" + answerIds.join(","),
      });
    }
  }
  return candidates;
}

function vertexCandidates(
  fold: FoldResult,
  faces: FoldFaceMap,
  hinges: ReadonlySet<string>,
): readonly MatchCandidate[] {
  const candidates: MatchCandidate[] = [];
  for (const group of fold.correspondence.vertices) {
    const positions = uniquePositions(
      group.positions2d.flatMap((position) => {
        const index = position.vertexIndex as 0 | 1 | 2 | 3;
        const face = faces.get(position.faceId);
        const point = face ? vertexPointOf(face, index) : null;
        if (!face || !INDEXES.includes(index) || point === null) return [];
        return [
          {
            faceId: position.faceId,
            index,
            partId: vertexPartId(position.faceId, index),
            point,
          },
        ];
      }),
    );
    for (const clue of positions) {
      const answerIds = sortedUnique(
        positions
          .filter(
            (position) =>
              position.faceId !== clue.faceId &&
              !hinges.has(pairKey(clue.faceId, position.faceId)) &&
              pointKey(position.point) !== pointKey(clue.point),
          )
          .map((position) => position.partId),
      );
      if (answerIds.length === 0) continue;
      candidates.push({
        kind: "vertex",
        clueId: clue.partId,
        answerIds,
        sortKey:
          group.foldedVertexId + "|" + clue.partId + "|" + answerIds.join(","),
      });
    }
  }
  return candidates;
}

function faceCandidates(
  fold: FoldResult,
  faces: FoldFaceMap,
  hinges: ReadonlySet<string>,
): readonly MatchCandidate[] {
  const adjacency = new Map<string, Set<string>>();
  for (const group of fold.correspondence.edges) {
    const members = sortedUnique(
      group.positions2d
        .filter((position) => faces.has(position.faceId))
        .map((position) => position.faceId),
    );
    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        const left = members[i];
        const right = members[j];
        if (left === right || hinges.has(pairKey(left, right))) continue;
        const leftSet = adjacency.get(left) ?? new Set<string>();
        const rightSet = adjacency.get(right) ?? new Set<string>();
        leftSet.add(right);
        rightSet.add(left);
        adjacency.set(left, leftSet);
        adjacency.set(right, rightSet);
      }
    }
  }
  return [...faces.keys()]
    .map((faceId) => {
      const answerIds = sortedUnique([...(adjacency.get(faceId) ?? [])]);
      return {
        kind: "face" as const,
        clueId: faceId,
        answerIds,
        sortKey: faceId + "|" + answerIds.join(","),
      };
    })
    .filter((candidate) => candidate.answerIds.length > 0);
}

export function buildNetMatchChallenges(
  layout: NetLayout,
  fold: FoldResult,
): readonly NetMatchChallenge[] {
  if (!fold.ok) return [];
  const faces = foldedFaceMap(layout, fold);
  if (faces.size === 0) return [];
  const hinges = hingeKeys(layout);
  const edge = firstCandidate(edgeCandidates(fold, faces, hinges));
  const vertex = firstCandidate(vertexCandidates(fold, faces, hinges));
  const face = firstCandidate(faceCandidates(fold, faces, hinges));
  if (edge === null || vertex === null || face === null) return [];
  return [toChallenge(edge), toChallenge(vertex), toChallenge(face)];
}
