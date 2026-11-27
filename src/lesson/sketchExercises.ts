import {
  edgeKey,
  type EdgeStyle,
  type SketchQuestion,
} from "../geometry/sketch";
import { getSolidTopology, type VertexId } from "../geometry/solid";

export type BoardStep = "repair" | "partial" | "full";
export type BoardPoint = {
  pointId: string;
  vertexId: VertexId;
  x: number;
  y: number;
};
export type EdgeMap = Record<string, EdgeStyle>;
export type QuestionConfig = {
  question: SketchQuestion;
  locked: EdgeMap;
  initial: EdgeMap;
};

const FIXED_VIEW = "front-top-right";
export const TARGET = { solidId: "cuboid-sketch-1", kind: "cuboid" as const };
export const VIEW = { id: FIXED_VIEW, direction: [2.2, 1.7, 4.5] as const };
const topology = getSolidTopology("solid-cuboid");
if (!topology.ok) throw new Error("SKETCH_CUBOID_TOPOLOGY_MISSING");
export const SKETCH_TOPOLOGY = topology.value;

const POINT_DATA: ReadonlyArray<readonly [string, VertexId, number, number]> = [
  ["p1", "v011", 70, 100],
  ["p2", "v111", 250, 100],
  ["p3", "v101", 250, 200],
  ["p4", "v001", 70, 200],
  ["p5", "v010", 132, 54],
  ["p6", "v110", 312, 54],
  ["p7", "v100", 312, 154],
  ["p8", "v000", 132, 154],
];
export const POINTS: BoardPoint[] = POINT_DATA.map(
  ([pointId, vertexId, x, y]) => ({ pointId, vertexId, x, y }),
);

type EdgeData = ReadonlyArray<readonly [string, string, EdgeStyle]>;

const pointByVertex = new Map(
  POINTS.map((point) => [point.vertexId, point.pointId]),
);
const visibleFaces = new Set(["fFront", "fTop", "fRight"]);
const visibleEdges = new Set(
  SKETCH_TOPOLOGY.faces
    .filter((face) => visibleFaces.has(face.id))
    .flatMap((face) => face.edgeIds),
);
const ALL_EDGES: EdgeData = SKETCH_TOPOLOGY.edges.map(
  ({ id, endpoints: [a, b] }) => [
    pointByVertex.get(a)!,
    pointByVertex.get(b)!,
    visibleEdges.has(id) ? "solid" : "dashed",
  ],
);

function answerMap(edges: EdgeData): EdgeMap {
  return Object.fromEntries(
    edges.map(([a, b, style]) => [edgeKey(a, b), style]),
  );
}

function questionFor(edges: EdgeData, locked: EdgeMap): SketchQuestion {
  return {
    target: {
      id: TARGET.solidId,
      edges: edges.map(([a, b, style]) => ({ a, b, style })),
    },
    fixedView: FIXED_VIEW,
    points: POINTS.map(({ pointId, x, y }) => ({ id: pointId, x, y })),
    lockedEdges: locked,
    answer: answerMap(edges),
  };
}

function configFor(
  edges: EdgeData,
  locked: EdgeMap,
  initial: EdgeMap = locked,
): QuestionConfig {
  return { locked, initial, question: questionFor(edges, locked) };
}

const REPAIR_KEY = edgeKey("p2", "p3");
const PARTIAL_MISSING = new Set([edgeKey("p1", "p4"), edgeKey("p4", "p8")]);
const PARTIAL_LOCKED = answerMap(
  ALL_EDGES.filter(([a, b]) => !PARTIAL_MISSING.has(edgeKey(a, b))),
);
const REPAIR_LOCKED = answerMap(
  ALL_EDGES.filter(([a, b]) => edgeKey(a, b) !== REPAIR_KEY),
);
const REPAIR_INITIAL: EdgeMap = {
  ...REPAIR_LOCKED,
  [REPAIR_KEY]: "dashed",
};

export const QUESTIONS: Record<BoardStep, QuestionConfig> = {
  repair: configFor(ALL_EDGES, REPAIR_LOCKED, REPAIR_INITIAL),
  partial: configFor(ALL_EDGES, PARTIAL_LOCKED),
  full: configFor(ALL_EDGES, {}),
};
