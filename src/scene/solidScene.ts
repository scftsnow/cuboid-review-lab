import * as THREE from "three";
import type { SolidDimensions } from "../geometry/solid";

const PART_KINDS = ["face", "edge", "vertex"] as const;
type PartKind = (typeof PART_KINDS)[number];

export type SolidSceneTopology = {
  dimensions: SolidDimensions;
  vertices: readonly {
    id: string;
    position: readonly [number, number, number];
  }[];
  edges: readonly { id: string; endpoints: readonly [string, string] }[];
  faces: readonly { id: string; vertexIds: readonly string[] }[];
};

export interface SolidSceneOptions {
  readonly visibleParts?: readonly PartKind[];
  readonly highlightedIds?: readonly string[];
  readonly opaqueFaces?: boolean;
}

export interface SolidSceneResult {
  scene: THREE.Scene;
  pickables: THREE.Object3D[];
}

export const SOLID_PART_COLORS: Readonly<Record<PartKind, string>> = {
  face: "#74c7ff",
  edge: "#163b57",
  vertex: "#ffc857",
};
const HIGHLIGHT_COLOR = 0xff7a3d;
export const SOLID_FACE_OPACITY = 0.28;
const HIGHLIGHTED_FACE_OPACITY = 0.72;
const SCALE = 1.5;

function createPickable(
  id: string,
  kind: PartKind,
  geometry: THREE.BufferGeometry,
  highlighted: boolean,
  opaqueFaces = false,
): THREE.Mesh {
  const opacity =
    kind === "face" && !opaqueFaces
      ? highlighted
        ? HIGHLIGHTED_FACE_OPACITY
        : SOLID_FACE_OPACITY
      : 1;
  const material = new THREE.MeshBasicMaterial({
    color: highlighted ? HIGHLIGHT_COLOR : SOLID_PART_COLORS[kind],
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.pickId = id;
  return mesh;
}

function pointFor(
  positions: ReadonlyMap<string, readonly [number, number, number]>,
  id: string,
  scale: THREE.Vector3,
): THREE.Vector3 {
  const [x, y, z] = positions.get(id) ?? [0, 0, 0];
  return new THREE.Vector3(
    (x - 0.5) * scale.x,
    (y - 0.5) * scale.y,
    (z - 0.5) * scale.z,
  );
}

export function buildSolidScene(
  topology: SolidSceneTopology,
  options: SolidSceneOptions = {},
): SolidSceneResult {
  const scene = new THREE.Scene();
  const result: SolidSceneResult = { scene, pickables: [] };
  const visibleParts = new Set<PartKind>(options.visibleParts ?? PART_KINDS);
  const highlightedIds = new Set<string>(options.highlightedIds ?? []);

  function addPart(
    id: string,
    kind: PartKind,
    geometry: THREE.BufferGeometry,
  ): void {
    const part = createPickable(
      id,
      kind,
      geometry,
      highlightedIds.has(id),
      options.opaqueFaces ?? false,
    );
    scene.add(part);
    result.pickables.push(part);
  }

  if (visibleParts.size === 0) {
    return result;
  }

  const positions = new Map(
    topology.vertices.map((vertex) => [vertex.id, vertex.position]),
  );

  const { width, height, depth } = topology.dimensions;
  const scale = new THREE.Vector3(width, height, depth).multiplyScalar(
    SCALE / Math.max(width, height, depth),
  );
  const point = (id: string) => pointFor(positions, id, scale);

  if (visibleParts.has("face")) {
    for (const face of topology.faces) {
      const values = face.vertexIds.flatMap((id) => {
        const vertex = point(id);
        return [vertex.x, vertex.y, vertex.z];
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(values, 3),
      );
      const triangles: number[] = [];
      for (let i = 1; i < face.vertexIds.length - 1; i++) {
        triangles.push(0, i, i + 1);
      }
      geometry.setIndex(triangles);
      geometry.computeVertexNormals();
      addPart(face.id, "face", geometry);
    }
  }

  if (visibleParts.has("edge")) {
    const up = new THREE.Vector3(0, 1, 0);
    for (const edge of topology.edges) {
      const start = point(edge.endpoints[0]);
      const end = point(edge.endpoints[1]);
      const direction = end.clone().sub(start);
      const part = createPickable(
        edge.id,
        "edge",
        new THREE.CylinderGeometry(0.04, 0.04, direction.length(), 8),
        highlightedIds.has(edge.id),
      );
      part.position.copy(start).add(end).multiplyScalar(0.5);
      part.quaternion.setFromUnitVectors(up, direction.normalize());
      scene.add(part);
      result.pickables.push(part);
    }
  }

  if (visibleParts.has("vertex")) {
    for (const vertex of topology.vertices) {
      const part = createPickable(
        vertex.id,
        "vertex",
        new THREE.SphereGeometry(0.09, 12, 12),
        highlightedIds.has(vertex.id),
      );
      part.position.copy(point(vertex.id));
      scene.add(part);
      result.pickables.push(part);
    }
  }

  return result;
}

export default buildSolidScene;
