import type { NetLayout, NetFace } from "../geometry/netLayout";

export type WorkshopMatchCase = {
  readonly layout: NetLayout;
  readonly kind: "edge" | "vertex";
};

type FaceSpec = readonly [
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
];

function facesFrom(specs: readonly FaceSpec[]): readonly NetFace[] {
  return specs.map(([id, x, y, width, height]) => ({
    id,
    size: { width, height },
    origin: { x, y },
    quarterTurns: 0,
  }));
}

function cubeCase(
  kind: WorkshopMatchCase["kind"],
  specs: readonly FaceSpec[],
): WorkshopMatchCase {
  return {
    kind,
    layout: {
      kind: "cube",
      sideLengths: [1, 1, 1],
      faces: facesFrom(specs),
    },
  };
}

function cuboidCase(
  kind: WorkshopMatchCase["kind"],
  specs: readonly FaceSpec[],
): WorkshopMatchCase {
  return {
    kind,
    layout: {
      kind: "cuboid",
      sideLengths: [1, 2, 3],
      faces: facesFrom(specs),
    },
  };
}

const cubeCases: readonly [
  WorkshopMatchCase,
  WorkshopMatchCase,
  WorkshopMatchCase,
  WorkshopMatchCase,
] = [
  cubeCase("edge", [
    ["f0", 1, 1, 1, 1],
    ["f1", 2, 1, 1, 1],
    ["f2", 0, 1, 1, 1],
    ["f3", 1, 2, 1, 1],
    ["f4", 1, 0, 1, 1],
    ["f5", 3, 1, 1, 1],
  ]),
  cubeCase("edge", [
    ["f0", 1, 1, 1, 1],
    ["f1", 2, 1, 1, 1],
    ["f2", 0, 1, 1, 1],
    ["f3", 1, 2, 1, 1],
    ["f4", 3, 1, 1, 1],
    ["f5", 2, 0, 1, 1],
  ]),
  cubeCase("vertex", [
    ["f0", 1, 1, 1, 1],
    ["f1", 2, 1, 1, 1],
    ["f2", 0, 1, 1, 1],
    ["f3", 1, 2, 1, 1],
    ["f4", 3, 1, 1, 1],
    ["f5", 0, 0, 1, 1],
  ]),
  cubeCase("vertex", [
    ["f0", 1, 1, 1, 1],
    ["f1", 2, 1, 1, 1],
    ["f2", 0, 1, 1, 1],
    ["f3", 1, 2, 1, 1],
    ["f4", 3, 1, 1, 1],
    ["f5", 3, 0, 1, 1],
  ]),
];

const cuboidCases: readonly [
  WorkshopMatchCase,
  WorkshopMatchCase,
  WorkshopMatchCase,
  WorkshopMatchCase,
] = [
  cuboidCase("edge", [
    ["f0", 0, 3, 1, 2],
    ["f1", 0, 0, 1, 3],
    ["f2", 1, 3, 3, 2],
    ["f3", 4, 3, 1, 2],
    ["f4", 1, 5, 3, 1],
    ["f5", 1, 6, 3, 2],
  ]),
  cuboidCase("edge", [
    ["f0", 1, 0, 3, 1],
    ["f1", 1, 1, 3, 2],
    ["f2", 1, 3, 3, 1],
    ["f3", 4, 0, 2, 1],
    ["f4", 0, 1, 1, 2],
    ["f5", 1, 4, 3, 2],
  ]),
  cuboidCase("vertex", [
    ["f0", 0, 4, 3, 1],
    ["f1", 3, 4, 2, 1],
    ["f2", 3, 1, 2, 3],
    ["f3", 5, 1, 1, 3],
    ["f4", 3, 0, 2, 1],
    ["f5", 3, 5, 2, 3],
  ]),
  cuboidCase("vertex", [
    ["f0", 3, 1, 2, 3],
    ["f1", 2, 1, 1, 3],
    ["f2", 2, 4, 1, 2],
    ["f3", 0, 1, 2, 3],
    ["f4", 5, 1, 1, 3],
    ["f5", 3, 0, 2, 1],
  ]),
];

export function workshopNetMatchCases(
  kind: NetLayout["kind"],
): readonly [
  WorkshopMatchCase,
  WorkshopMatchCase,
  WorkshopMatchCase,
  WorkshopMatchCase,
] {
  return kind === "cube" ? cubeCases : cuboidCases;
}
