import {
  edgeKey,
  gradeSketch,
  type SketchEdgeMap,
  type SketchQuestion,
} from "../geometry/sketch";
import { POINTS, SKETCH_TOPOLOGY } from "../lesson/sketchExercises";

type Side = "left" | "right";
type TopViewSpec = {
  id: string;
  side: Side;
  rearX: number;
  rearY: number;
  frontWidth: number;
  frontHeight: number;
};

function makeView({
  id,
  side,
  rearX,
  rearY,
  frontWidth,
  frontHeight,
}: TopViewSpec) {
  const positions = new Map(
    POINTS.map(({ pointId, vertexId }) => {
      const [, x, y, z] = vertexId;
      const rear = z === "0";
      return [
        pointId,
        {
          x: Number(x) * frontWidth + (rear ? rearX : 0),
          y: (1 - Number(y)) * frontHeight + (rear ? rearY : 0),
        },
      ];
    }),
  );
  const byVertex = new Map(
    POINTS.map((point) => [point.vertexId, point.pointId]),
  );
  const visibleFaces = new Set([
    "fFront",
    side === "left" ? "fLeft" : "fRight",
    "fTop",
  ]);
  const faces = SKETCH_TOPOLOGY.faces.filter((face) =>
    visibleFaces.has(face.id),
  );
  const visible = new Set(faces.flatMap((face) => face.edgeIds));
  const polygons = faces.map(({ id, vertexIds }) => ({
    id,
    points: vertexIds
      .map((vertexId) => {
        const { x, y } = positions.get(byVertex.get(vertexId)!)!;
        return `${x},${y}`;
      })
      .join(" "),
  }));
  const answer: SketchEdgeMap = Object.fromEntries(
    SKETCH_TOPOLOGY.edges.map(({ id, endpoints: [a, b] }) => [
      edgeKey(byVertex.get(a)!, byVertex.get(b)!),
      visible.has(id) ? "solid" : "dashed",
    ]),
  );
  const question: SketchQuestion = {
    fixedView: id,
    target: "cuboid",
    points: Array.from(positions, ([id, coordinates]) => ({
      id,
      ...coordinates,
    })),
    answer,
  };
  return { id, question, positions, answer, polygons };
}

const rightTop = makeView({
  id: "right-top",
  side: "right",
  rearX: 62,
  rearY: -46,
  frontWidth: 180,
  frontHeight: 104,
});
const leftTop = makeView({
  id: "left-top",
  side: "left",
  rearX: -62,
  rearY: -46,
  frontWidth: 164,
  frontHeight: 96,
});
const leftTopHigh = makeView({
  id: "left-top-high",
  side: "left",
  rearX: -78,
  rearY: -72,
  frontWidth: 156,
  frontHeight: 88,
});
const rightTopHigh = makeView({
  id: "right-top-high",
  side: "right",
  rearX: 78,
  rearY: -64,
  frontWidth: 168,
  frontHeight: 92,
});

export type WorkshopSketchView = typeof rightTop;
type Segment = readonly [string, string];
const keys = (segments: readonly Segment[]) =>
  segments.map(([a, b]) => edgeKey(a, b));

function find(view: WorkshopSketchView, segments: readonly Segment[]) {
  const expected = keys(segments);
  const initial = { ...view.answer };
  for (const id of expected)
    initial[id] = initial[id] === "solid" ? "dashed" : "solid";
  return { ...view, initial, expected };
}

function draw(view: WorkshopSketchView, segments: readonly Segment[]) {
  const initial = { ...view.answer };
  for (const id of keys(segments)) delete initial[id];
  return { ...view, initial };
}

export const referenceSketch = rightTop;
export const FIND_PROBLEMS = [
  find(rightTop, [["p2", "p3"]]),
  find(leftTopHigh, [
    ["p1", "p2"],
    ["p6", "p7"],
  ]),
  find(leftTop, [
    ["p1", "p5"],
    ["p6", "p7"],
    ["p7", "p8"],
  ]),
];
export const DRAW_PROBLEMS = [
  draw(rightTop, [
    ["p1", "p4"],
    ["p4", "p8"],
  ]),
  draw(leftTop, [
    ["p1", "p2"],
    ["p3", "p7"],
    ["p5", "p8"],
  ]),
  draw(rightTopHigh, [
    ["p2", "p6"],
    ["p3", "p4"],
    ["p1", "p5"],
    ["p5", "p8"],
  ]),
];

export const gradeWorkshopDrawing = (
  view: WorkshopSketchView,
  edges: SketchEdgeMap,
) => gradeSketch(view.question, edges);
