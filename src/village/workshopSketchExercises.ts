import {
  edgeKey,
  gradeSketch,
  type SketchEdgeMap,
  type SketchQuestion,
} from "../geometry/sketch";
import { POINTS, SKETCH_TOPOLOGY } from "../lesson/sketchExercises";

type Side = "left" | "right";
type Height = "top" | "bottom";

function makeView(side: Side, height: Height) {
  const offsetX = side === "left" ? -62 : 62;
  const offsetY = height === "bottom" ? 46 : -46;
  const frontWidth = side === "left" ? 164 : 180;
  const frontHeight = height === "bottom" ? 96 : 104;
  const positions = new Map(
    POINTS.map(({ pointId, vertexId }) => {
      const [, x, y, z] = vertexId;
      const rear = z === "0";
      return [
        pointId,
        {
          x: Number(x) * frontWidth + (rear ? offsetX : 0),
          y: (1 - Number(y)) * frontHeight + (rear ? offsetY : 0),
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
    height === "bottom" ? "fBottom" : "fTop",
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
  const viewId = `${side}-${height}`;
  const question: SketchQuestion = {
    fixedView: viewId,
    target: "cuboid",
    points: Array.from(positions, ([id, coordinates]) => ({
      id,
      ...coordinates,
    })),
    answer,
  };
  return { id: viewId, question, positions, answer, polygons };
}

const rightTop = makeView("right", "top");
const leftTop = makeView("left", "top");
const rightBottom = makeView("right", "bottom");
const leftBottom = makeView("left", "bottom");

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
  find(leftTop, [
    ["p1", "p2"],
    ["p6", "p7"],
  ]),
  find(rightBottom, [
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
  draw(leftBottom, [
    ["p1", "p2"],
    ["p3", "p7"],
    ["p5", "p6"],
  ]),
  draw(leftTop, [
    ["p2", "p6"],
    ["p3", "p4"],
    ["p6", "p7"],
    ["p7", "p8"],
  ]),
];

export const gradeWorkshopDrawing = (
  view: WorkshopSketchView,
  edges: SketchEdgeMap,
) => gradeSketch(view.question, edges);
