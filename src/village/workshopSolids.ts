import { getSolidTopology, type SolidLabel } from "../geometry/solid";
import { buildSolidScene, type SolidSceneTopology } from "../scene/solidScene";

export const workshopFigures = [
  { id: "solid-cuboid", answer: "직육면체" },
  { id: "solid-cube", answer: "정육면체" },
  { id: "workshop-hexahedron", answer: "그 외" },
  { id: "solid-triangular-prism", answer: "그 외" },
] as const satisfies readonly { id: string; answer: SolidLabel }[];

export type WorkshopFigureId = (typeof workshopFigures)[number]["id"];

export const workshopPartLabels = {
  face: "면",
  edge: "모서리",
  vertex: "꼭짓점",
} as const;

export type WorkshopPartKind = keyof typeof workshopPartLabels;
export const workshopPartKinds = Object.keys(
  workshopPartLabels,
) as WorkshopPartKind[];

function boxTopology(id: "solid-cuboid" | "solid-cube") {
  const topology = getSolidTopology(id);
  if (!topology.ok) throw new Error("WORKSHOP_BOX_TOPOLOGY_MISSING");
  return topology.value;
}

const cuboid = boxTopology("solid-cuboid");

export const workshopParts = {
  face: cuboid.faces.map(({ id }) => id),
  edge: cuboid.edges.map(({ id }) => id),
  vertex: cuboid.vertices.map(({ id }) => id),
} satisfies Record<WorkshopPartKind, readonly string[]>;

export const workshopPartIds: readonly string[] = workshopPartKinds.flatMap(
  (kind) => [...workshopParts[kind]] as string[],
);

export function isWorkshopPart(kind: WorkshopPartKind, id: string) {
  return (workshopParts[kind] as readonly string[]).includes(id);
}

const hexahedron: SolidSceneTopology = {
  ...cuboid,
  dimensions: { width: 4, height: 3, depth: 3 },
  vertices: cuboid.vertices.map((vertex) => {
    const [x, y, z] = vertex.position;
    return y === 0
      ? vertex
      : { id: vertex.id, position: [0.3 + x * 0.62, y, z] };
  }),
};

const triangle: SolidSceneTopology = {
  dimensions: { width: 3, height: 3, depth: 2.7 },
  vertices: [
    { id: "a", position: [0, 0, 0] },
    { id: "b", position: [1, 0, 0] },
    { id: "c", position: [0.5, 1, 0] },
    { id: "d", position: [0, 0, 1] },
    { id: "e", position: [1, 0, 1] },
    { id: "f", position: [0.5, 1, 1] },
  ],
  edges: ["ab", "bc", "ca", "de", "ef", "fd", "ad", "be", "cf"].map((id) => ({
    id,
    endpoints: [id[0], id[1]],
  })),
  faces: ["abc", "def", "abed", "bcfe", "cadf"].map((id) => ({
    id,
    vertexIds: [...id],
  })),
};

const figures: Record<WorkshopFigureId, SolidSceneTopology> = {
  "solid-cuboid": cuboid,
  "solid-cube": boxTopology("solid-cube"),
  "workshop-hexahedron": hexahedron,
  "solid-triangular-prism": triangle,
};

export function buildWorkshopSolid(id: WorkshopFigureId) {
  return buildSolidScene(figures[id]);
}
