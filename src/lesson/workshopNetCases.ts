import { foldNetLayout } from "../geometry/netFold";
import { gradeNet, type NetTarget } from "../geometry/netGrade";
import {
  validateNetLayout,
  type NetFace,
  type NetLayout,
} from "../geometry/netLayout";
import { workshopNetDrawingCases } from "./workshopNetDrawingCases";
import { workshopNetMatchCases } from "./workshopNetMatchCases";

export type WorkshopNetKind = "cube" | "cuboid";
export type WorkshopDrawCase = { layout: NetLayout; missingFace: NetFace };
export type WorkshopNetCases = {
  readonly observe: readonly [NetLayout, NetLayout, NetLayout];
  readonly classify: readonly [NetLayout, NetLayout, NetLayout, NetLayout];
  readonly match: NetLayout;
  readonly draw: WorkshopDrawCase;
  readonly drawing: ReturnType<typeof workshopNetDrawingCases>;
  readonly correspond: ReturnType<typeof workshopNetMatchCases>;
};

const TARGETS: Readonly<Record<WorkshopNetKind, NetTarget>> = {
  cube: { kind: "cube", sideLengths: [1, 1, 1] },
  cuboid: { kind: "cuboid", sideLengths: [2, 3, 4] },
};

function net(kind: WorkshopNetKind, text: string): NetLayout {
  return {
    kind,
    sideLengths: TARGETS[kind].sideLengths,
    faces: text.split(";").map((part, index) => {
      const [x, y, width = 1, height = width] = part.split(",").map(Number);
      return {
        id: `F${index + 1}`,
        origin: { x, y },
        size: { width, height },
        quarterTurns: 0,
      };
    }),
  };
}

function draw(
  kind: WorkshopNetKind,
  built: string,
  missing: string,
): WorkshopDrawCase {
  const [x, y, width = 1, height = width] = missing.split(",").map(Number);
  return {
    layout: net(kind, built),
    missingFace: {
      id: `F${built.split(";").length + 1}`,
      origin: { x, y },
      size: { width, height },
      quarterTurns: 0,
    },
  };
}

function cubeCases(): WorkshopNetCases {
  const observe = [
    net("cube", "1,1;1,0;0,1;1,2;2,1;1,3"),
    net("cube", "2,0;1,1;2,1;0,2;1,2;0,3"),
    net("cube", "1,0;1,1;0,2;1,2;0,3;0,4"),
  ] as const;
  const classify = [
    net("cube", "3,0;0,1;1,1;2,1;3,1;3,2"),
    net("cube", "2,0;0,1;1,1;2,1;2,2;3,2"),
    net("cube", "0,0;1,0;2,0;3,0;0,1;0,2"),
    net("cube", "0,1;1,1;2,1;3,1;0,0;2,0"),
  ] as const;
  return {
    observe,
    classify,
    match: observe[0],
    draw: draw("cube", "1,0;1,1;1,2;0,3;1,3", "2,2"),
    drawing: workshopNetDrawingCases("cube"),
    correspond: workshopNetMatchCases("cube"),
  };
}

function cuboidCases(): WorkshopNetCases {
  const observe = [
    net("cuboid", "3,3,2,4;3,0,2,3;0,3,3,4;3,7,2,3;5,3,3,4;3,10,2,4"),
    net("cuboid", "7,0,2,3;4,3,3,4;7,3,2,4;0,7,4,2;4,7,3,2;0,9,4,3"),
    net("cuboid", "4,0,2,3;4,3,2,4;0,7,4,3;4,7,2,3;0,10,4,2;0,12,4,3"),
  ] as const;
  const classify = [
    net("cuboid", "8,0,2,3;0,3,3,4;3,3,2,4;5,3,3,4;8,3,2,4;8,7,2,3"),
    net("cuboid", "5,0,2,3;0,3,2,4;2,3,3,4;5,3,2,4;5,7,2,3;7,7,4,3"),
    net("cuboid", "5,3,2,3;5,0,2,3;5,6,2,4;2,6,3,4;0,6,2,4;7,6,3,4"),
    net("cuboid", "0,3,3,4;3,3,2,4;5,3,3,4;8,3,2,4;3,0,2,3;8,0,2,3"),
  ] as const;
  return {
    observe,
    classify,
    match: observe[0],
    draw: draw(
      "cuboid",
      "3,0,2,3;3,3,2,4;3,7,2,3;0,10,3,4;3,10,2,4",
      "5,7,4,3",
    ),
    drawing: workshopNetDrawingCases("cuboid"),
    correspond: workshopNetMatchCases("cuboid"),
  };
}

function verifyCases(cases: WorkshopNetCases, kind: WorkshopNetKind): void {
  const target = TARGETS[kind];
  const closed = (layout: NetLayout, expected: NetTarget) =>
    foldNetLayout(layout).ok && gradeNet(layout, expected, "complete").ok;
  const fitsOwnTarget = (layout: NetLayout) =>
    closed(layout, { kind: layout.kind, sideLengths: layout.sideLengths });
  const [validA, validB, collision, fourth] = cases.classify;
  const collisionFold = foldNetLayout(collision);
  const fourthFold = foldNetLayout(fourth);
  const fourthValidation = validateNetLayout(fourth, "complete");
  const drawingValid = cases.drawing.every(({ layout, missingFaces }) =>
    fitsOwnTarget({ ...layout, faces: [...layout.faces, ...missingFaces] }),
  );
  if (
    cases.classify.length !== 4 ||
    new Set(cases.classify.map((layout) => JSON.stringify(layout))).size !==
      4 ||
    !validA ||
    !validB ||
    !closed(validA, target) ||
    !closed(validB, target) ||
    collision.faces.length !== 6 ||
    !collisionFold.reasons.some(
      (reason) => reason.code === "FACE_OVERLAP_3D",
    ) ||
    collisionFold.reasons.some(
      (reason) => reason.code === "DISCONNECTED_FACE",
    ) ||
    fourth.faces.length !== 6 ||
    !fourthValidation.ok ||
    !fourthValidation.complete ||
    !fourthFold.reasons.some((reason) => reason.code === "FACE_OVERLAP_3D") ||
    fourthFold.reasons.some((reason) => reason.code === "DISCONNECTED_FACE") ||
    !cases.observe.every((layout) => closed(layout, target)) ||
    !closed(cases.match, target) ||
    !closed(
      {
        ...cases.draw.layout,
        faces: [...cases.draw.layout.faces, cases.draw.missingFace],
      },
      target,
    ) ||
    !drawingValid ||
    cases.correspond.length !== 4 ||
    cases.correspond.some(({ layout }) => !fitsOwnTarget(layout))
  ) {
    throw new Error(`Invalid ${kind} workshop example`);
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
