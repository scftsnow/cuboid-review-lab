import type { NetLayout } from "../geometry/netLayout";
import type { NetFace } from "../geometry/netLayoutGeometry";

export type WorkshopDrawingCase = {
  layout: NetLayout;
  missingFaces: readonly [NetFace, NetFace];
};

const cubeSideLengths = [1, 1, 1] as const;
const cuboidSideLengths = [1, 2, 3] as const;

function face(
  id: string,
  x: number,
  y: number,
  width = 1,
  height = 1,
): NetFace {
  return { id, origin: { x, y }, size: { width, height }, quarterTurns: 0 };
}

const cubeIndependent: WorkshopDrawingCase = {
  layout: {
    kind: "cube",
    sideLengths: cubeSideLengths,
    faces: [
      face("cube-independent-0", 2, 1),
      face("cube-independent-1", 2, 2),
      face("cube-independent-2", 2, 3),
      face("cube-independent-3", 2, 4),
    ],
  },
  missingFaces: [
    face("cube-independent-left", 1, 2),
    face("cube-independent-right", 3, 2),
  ],
};

const cubeSharedEdge: WorkshopDrawingCase = {
  layout: {
    kind: "cube",
    sideLengths: cubeSideLengths,
    faces: [
      face("cube-shared-0", 3, 1),
      face("cube-shared-1", 2, 2),
      face("cube-shared-2", 3, 2),
      face("cube-shared-3", 2, 3),
    ],
  },
  missingFaces: [face("cube-shared-4", 1, 3), face("cube-shared-5", 1, 4)],
};

const cuboidIndependent: WorkshopDrawingCase = {
  layout: {
    kind: "cuboid",
    sideLengths: cuboidSideLengths,
    faces: [
      face("cuboid-independent-face-0", 2, 1, 3, 1),
      face("cuboid-independent-face-1", 2, 2, 3, 2),
      face("cuboid-independent-face-2", 2, 4, 3, 1),
      face("cuboid-independent-face-3", 2, 5, 3, 2),
    ],
  },
  missingFaces: [
    face("cuboid-independent-face-4", 1, 2, 1, 2),
    face("cuboid-independent-face-5", 5, 5, 1, 2),
  ],
};

const cuboidSharedEdge: WorkshopDrawingCase = {
  layout: {
    kind: "cuboid",
    sideLengths: cuboidSideLengths,
    faces: [
      face("cuboid-shared-face-0", 2, 4, 3, 1),
      face("cuboid-shared-face-1", 2, 5, 3, 2),
      face("cuboid-shared-face-2", 1, 5, 1, 2),
      face("cuboid-shared-face-3", 5, 5, 1, 2),
    ],
  },
  missingFaces: [
    face("cuboid-shared-face-4", 2, 2, 3, 2),
    face("cuboid-shared-face-5", 2, 1, 3, 1),
  ],
};

const drawingCases: Record<
  NetLayout["kind"],
  readonly [WorkshopDrawingCase, WorkshopDrawingCase]
> = {
  cube: [cubeIndependent, cubeSharedEdge],
  cuboid: [cuboidIndependent, cuboidSharedEdge],
};

export function workshopNetDrawingCases(
  kind: NetLayout["kind"],
): readonly [WorkshopDrawingCase, WorkshopDrawingCase] {
  return drawingCases[kind];
}
