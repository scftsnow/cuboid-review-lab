import { foldNetLayout } from "../geometry/netFold";
import { gradeNet, type NetTarget } from "../geometry/netGrade";
import type { NetFace, NetLayout } from "../geometry/netLayout";

export type WorkshopNetKind = "cube" | "cuboid";
export type WorkshopDrawCase = { layout: NetLayout; missingFace: NetFace };
export type WorkshopNetCases = {
  readonly observe: readonly [NetLayout, NetLayout, NetLayout];
  readonly classify: readonly [NetLayout, NetLayout, NetLayout];
  readonly match: NetLayout;
  readonly draw: WorkshopDrawCase;
};

type Rectangle = readonly [
  x: number,
  y: number,
  width?: number,
  height?: number,
];
const TARGETS: Readonly<Record<WorkshopNetKind, NetTarget>> = {
  cube: { kind: "cube", sideLengths: [1, 1, 1] },
  cuboid: { kind: "cuboid", sideLengths: [2, 3, 4] },
};

function face(
  [x, y, width = 1, height = width]: Rectangle,
  index: number,
): NetFace {
  return {
    id: `F${index + 1}`,
    origin: { x, y },
    size: { width, height },
    quarterTurns: 0,
  };
}

function layoutOf(
  kind: WorkshopNetKind,
  rectangles: readonly Rectangle[],
): NetLayout {
  return {
    kind,
    sideLengths: TARGETS[kind].sideLengths,
    faces: rectangles.map(face),
  };
}

function drawCase(
  kind: WorkshopNetKind,
  built: readonly Rectangle[],
  missing: Rectangle,
): WorkshopDrawCase {
  return {
    layout: layoutOf(kind, built),
    missingFace: face(missing, built.length),
  };
}

function cubeCases(): WorkshopNetCases {
  const net = (parts: readonly Rectangle[]) => layoutOf("cube", parts);
  const match = net([
    [1, 1],
    [1, 0],
    [0, 1],
    [1, 2],
    [2, 1],
    [1, 3],
  ]);
  return {
    observe: [
      match,
      net([
        [2, 0],
        [1, 1],
        [2, 1],
        [0, 2],
        [1, 2],
        [0, 3],
      ]),
      net([
        [1, 0],
        [1, 1],
        [0, 2],
        [1, 2],
        [0, 3],
        [0, 4],
      ]),
    ],
    classify: [
      net([
        [3, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
        [3, 2],
      ]),
      net([
        [2, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [2, 2],
        [3, 2],
      ]),
      net([
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
      ]),
    ],
    match,
    draw: drawCase(
      "cube",
      [
        [1, 0],
        [1, 1],
        [1, 2],
        [0, 3],
        [1, 3],
      ],
      [2, 2],
    ),
  };
}

function cuboidCases(): WorkshopNetCases {
  const net = (parts: readonly Rectangle[]) => layoutOf("cuboid", parts);
  const match = net([
    [3, 3, 2, 4],
    [3, 0, 2, 3],
    [0, 3, 3, 4],
    [3, 7, 2, 3],
    [5, 3, 3, 4],
    [3, 10, 2, 4],
  ]);
  return {
    observe: [
      match,
      net([
        [7, 0, 2, 3],
        [4, 3, 3, 4],
        [7, 3, 2, 4],
        [0, 7, 4, 2],
        [4, 7, 3, 2],
        [0, 9, 4, 3],
      ]),
      net([
        [4, 0, 2, 3],
        [4, 3, 2, 4],
        [0, 7, 4, 3],
        [4, 7, 2, 3],
        [0, 10, 4, 2],
        [0, 12, 4, 3],
      ]),
    ],
    classify: [
      net([
        [8, 0, 2, 3],
        [0, 3, 3, 4],
        [3, 3, 2, 4],
        [5, 3, 3, 4],
        [8, 3, 2, 4],
        [8, 7, 2, 3],
      ]),
      net([
        [5, 0, 2, 3],
        [0, 3, 2, 4],
        [2, 3, 3, 4],
        [5, 3, 2, 4],
        [5, 7, 2, 3],
        [7, 7, 4, 3],
      ]),
      net([
        [5, 3, 2, 3],
        [5, 0, 2, 3],
        [5, 6, 2, 4],
        [2, 6, 3, 4],
        [0, 6, 2, 4],
        [7, 6, 3, 4],
      ]),
    ],
    match,
    draw: drawCase(
      "cuboid",
      [
        [3, 0, 2, 3],
        [3, 3, 2, 4],
        [3, 7, 2, 3],
        [0, 10, 3, 4],
        [3, 10, 2, 4],
      ],
      [5, 7, 4, 3],
    ),
  };
}

function verifyCases(cases: WorkshopNetCases, kind: WorkshopNetKind): void {
  const target = TARGETS[kind];
  const closed = (net: NetLayout) =>
    foldNetLayout(net).ok && gradeNet(net, target, "complete").ok;
  const { layout, missingFace } = cases.draw;
  if (
    !cases.observe.every(closed) ||
    !closed(cases.match) ||
    !closed({ ...layout, faces: [...layout.faces, missingFace] })
  ) {
    throw new Error(`Invalid ${kind} workshop example`);
  }
  const [first, second, collision] = cases.classify;
  if (
    !closed(first) ||
    !closed(second) ||
    !gradeNet(collision, target, "complete").reasons.includes("FACE_OVERLAP_3D")
  ) {
    throw new Error(`Invalid ${kind} classification example`);
  }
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
