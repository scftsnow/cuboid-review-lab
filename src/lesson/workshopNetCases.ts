import { foldNetLayout } from "../geometry/netFold";
import { gradeNet, type NetTarget } from "../geometry/netGrade";
import {
  validateNetLayout,
  type NetFace,
  type NetLayout,
} from "../geometry/netLayout";

export type WorkshopNetKind = "cube" | "cuboid";
export type WorkshopDrawCase = { layout: NetLayout; missingFace: NetFace };
export type WorkshopNetCases = {
  readonly observe: readonly [NetLayout, NetLayout, NetLayout];
  readonly classify: readonly [NetLayout, NetLayout, NetLayout, NetLayout];
  readonly match: NetLayout;
  readonly draw: WorkshopDrawCase;
};

const TARGETS: Readonly<Record<WorkshopNetKind, NetTarget>> = {
  cube: { kind: "cube", sideLengths: [1, 1, 1] },
  cuboid: { kind: "cuboid", sideLengths: [2, 3, 4] },
};

const face = (
  id: string,
  x: number,
  y: number,
  width = 1,
  height = width,
): NetFace => ({
  id,
  origin: { x, y },
  size: { width, height },
  quarterTurns: 0,
});

const layoutOf = (
  kind: WorkshopNetKind,
  faces: readonly NetFace[],
): NetLayout => ({ kind, sideLengths: TARGETS[kind].sideLengths, faces });

const pairKey = (a: string, b: string): string => [a, b].sort().join("|");

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`workshopNetCases: ${message}`);
}

function reasonsOf(
  net: NetLayout,
  kind: WorkshopNetKind,
): ReturnType<typeof gradeNet>["reasons"][number][] {
  return [...gradeNet(net, TARGETS[kind], "complete").reasons];
}

function verifyAliases(net: NetLayout): void {
  const shared = new Set(
    validateNetLayout(net).sharedEdges.map((edge) =>
      pairKey(edge.a.faceId, edge.b.faceId),
    ),
  );
  const folded = foldNetLayout(net);
  assert(
    shared.has(pairKey("edge-a", "edge-b")),
    "match must join the flat edge aliases along a full edge",
  );
  assert(
    folded.correspondence.vertices.some(
      (vertex) =>
        vertex.positions2d.length >= 2 &&
        ["vertex-a", "vertex-b"].every((id) => vertex.faceIds.includes(id)),
    ),
    "match must fold the vertex aliases onto the same solid vertex",
  );
  assert(
    !shared.has(pairKey("cut-a", "cut-b")),
    "match must keep the cut-edge aliases apart in the flat net",
  );
  assert(
    folded.correspondence.edges.some(
      (edge) =>
        edge.positions2d.length === 2 &&
        ["cut-a", "cut-b"].every((id) => edge.faceIds.includes(id)),
    ),
    "match must bring the cut-edge aliases together when folded",
  );
}

function verifyCases(cases: WorkshopNetCases, kind: WorkshopNetKind): void {
  const target = TARGETS[kind];
  cases.observe.forEach((net, index) => {
    assert(
      foldNetLayout(net).ok && gradeNet(net, target, "complete").ok,
      `observe ${index} must be a closed net`,
    );
  });
  cases.classify.forEach((net, index) => {
    const pass = foldNetLayout(net).ok && gradeNet(net, target, "complete").ok;
    assert(pass === index < 2, `classify ${index} has the wrong verdict`);
  });
  assert(
    reasonsOf(cases.classify[2], kind).includes("FACE_OVERLAP_3D"),
    "classify collision must fold into an overlapping face",
  );
  assert(
    reasonsOf(cases.classify[3], kind).includes("DISCONNECTED"),
    "classify detached candidate must be disconnected",
  );
  assert(
    foldNetLayout(cases.match).ok &&
      gradeNet(cases.match, target, "complete").ok,
    "match must be a closed net",
  );
  verifyAliases(cases.match);
  assert(
    reasonsOf(cases.draw.layout, kind).includes("INCOMPLETE_FACE_SET"),
    "draw must supply exactly five faces",
  );
  const completed = layoutOf(kind, [
    ...cases.draw.layout.faces,
    cases.draw.missingFace,
  ]);
  assert(
    foldNetLayout(completed).ok && gradeNet(completed, target, "complete").ok,
    "draw completion must close the solid",
  );
}

const cubeAliasNet = (): NetLayout =>
  layoutOf("cube", [
    face("edge-a", 1, 1),
    face("edge-b", 1, 0),
    face("vertex-a", 0, 1),
    face("vertex-b", 1, 2),
    face("cut-a", 2, 1),
    face("cut-b", 1, 3),
  ]);

function cubeCases(): WorkshopNetCases {
  const rowNet = layoutOf("cube", [
    face("F1", 1, 0),
    face("F2", 0, 1),
    face("F3", 1, 1),
    face("F4", 2, 1),
    face("F5", 3, 1),
    face("F6", 1, 2),
  ]);
  const stairNet = layoutOf("cube", [
    face("F1", 0, 0),
    face("F2", 0, 1),
    face("F3", 0, 2),
    face("F4", 1, 2),
    face("F5", 1, 3),
    face("F6", 1, 4),
  ]);
  const collision = layoutOf("cube", [
    face("A", 0, 0),
    face("B", 1, 0),
    face("C", 0, 1),
    face("D", 1, 1),
    face("E", 0, 2),
    face("F", 1, 2),
  ]);
  const match = cubeAliasNet();
  const detached = layoutOf("cube", [
    ...match.faces.filter((item) => item.id !== "cut-b"),
    face("cut-b", 8, 8),
  ]);
  return {
    observe: [match, rowNet, stairNet],
    classify: [rowNet, stairNet, collision, detached],
    match,
    draw: {
      layout: layoutOf("cube", [
        face("F1", 1, 1),
        face("F2", 1, 0),
        face("F3", 0, 1),
        face("F4", 1, 2),
        face("F5", 2, 1),
      ]),
      missingFace: face("F6", 1, 3),
    },
  };
}

const cuboidAliasNet = (): NetLayout =>
  layoutOf("cuboid", [
    face("edge-a", 3, 3, 2, 4),
    face("edge-b", 3, 0, 2, 3),
    face("vertex-a", 0, 3, 3, 4),
    face("vertex-b", 3, 7, 2, 3),
    face("cut-a", 5, 3, 3, 4),
    face("cut-b", 3, 10, 2, 4),
  ]);

function cuboidCases(): WorkshopNetCases {
  const chainNet = layoutOf("cuboid", [
    face("F1", 0, 3, 3, 4),
    face("F2", 3, 3, 2, 4),
    face("F3", 5, 3, 3, 4),
    face("F4", 8, 0, 2, 3),
    face("F5", 8, 3, 2, 4),
    face("F6", 8, 7, 2, 3),
  ]);
  const columnNet = layoutOf("cuboid", [
    face("F1", 0, 0, 2, 3),
    face("F2", 0, 3, 2, 4),
    face("F3", 0, 7, 2, 3),
    face("F4", 2, 3, 3, 4),
    face("F5", 5, 3, 2, 4),
    face("F6", 7, 3, 3, 4),
  ]);
  const collision = layoutOf("cuboid", [
    face("A", 0, 0, 2, 3),
    face("B", 0, -3, 2, 3),
    face("C", 0, 3, 2, 4),
    face("D", -3, 3, 3, 4),
    face("E", -5, 3, 2, 4),
    face("F", 2, 3, 3, 4),
  ]);
  const match = cuboidAliasNet();
  const detached = layoutOf("cuboid", [
    ...match.faces.filter((item) => item.id !== "cut-b"),
    face("cut-b", 20, 20, 2, 4),
  ]);
  return {
    observe: [match, chainNet, columnNet],
    classify: [chainNet, columnNet, collision, detached],
    match,
    draw: {
      layout: layoutOf("cuboid", [
        face("F1", 3, 3, 2, 4),
        face("F2", 3, 0, 2, 3),
        face("F3", 0, 3, 3, 4),
        face("F4", 3, 7, 2, 3),
        face("F5", 5, 3, 3, 4),
      ]),
      missingFace: face("F6", 3, 10, 2, 4),
    },
  };
}

const cache = new Map<WorkshopNetKind, WorkshopNetCases>();

export function workshopNetCases(kind: WorkshopNetKind): WorkshopNetCases {
  const cached = cache.get(kind);
  if (cached) return cached;
  const cases = kind === "cube" ? cubeCases() : cuboidCases();
  verifyCases(cases, kind);
  cache.set(kind, cases);
  return cases;
}
