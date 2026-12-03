import {
  DoubleSide,
  GridHelper,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type Raycaster,
  type Scene,
} from "three";
import { FOUNTAIN_GRID } from "../geometry/fountainBuild";
import { createFountainCornerHandles } from "./fountainCornerHandles";
import { WORKSHOP_FACES } from "../progress/workshopParts";
import type { FountainBox } from "./fountainDraftStorage";
import type { FountainBuildView, FountainHit } from "./fountainInteraction";
import {
  createFountainPartMesh,
  FOUNTAIN_PART_SCALE as SCALE,
  positionFountainBox,
  type FountainPartMesh,
} from "./fountainPartMesh";

const CELLS = FOUNTAIN_GRID.max.x + 1;
export const FOUNTAIN_FLOOR_CENTER = ((CELLS - 1) * SCALE) / 2;
const UNIT = { width: 1, height: 1, depth: 1 };
const UP = { x: 0, y: 1, z: 0 };

export function createFountainBuildDisplay(scene: Scene) {
  const floor = new Mesh(
    new PlaneGeometry(CELLS * SCALE, CELLS * SCALE),
    new MeshBasicMaterial({ color: 0xd8eadf, side: DoubleSide }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(FOUNTAIN_FLOOR_CENTER, -SCALE / 2, FOUNTAIN_FLOOR_CENTER);
  const grid = new GridHelper(CELLS * SCALE, CELLS, 0x648c78, 0x96b4a5);
  grid.position.copy(floor.position).add(new Vector3(0, 0.002, 0));
  scene.add(floor, grid);

  const handles = createFountainCornerHandles(scene);

  const boxes = new Map<string, FountainPartMesh>();
  let ghost: FountainPartMesh | null = null;

  function create(box: FountainBox, ghostMode: boolean) {
    const mesh = createFountainPartMesh(
      {
        id: box.partId,
        dimensions: UNIT,
        faces: ghostMode ? undefined : box.faces,
      },
      ghostMode ? "ghost" : "placed",
    );
    mesh.object.children[0].userData.placementId = box.placementId;
    scene.add(mesh.object);
    return mesh;
  }

  function sync(view: FountainBuildView) {
    const live = new Set(view.placements.map((box) => box.placementId));
    for (const [id, mesh] of boxes) {
      if (live.has(id)) continue;
      scene.remove(mesh.object);
      mesh.dispose();
      boxes.delete(id);
    }
    for (const box of view.placements) {
      const current = boxes.get(box.placementId) ?? create(box, false);
      boxes.set(box.placementId, current);
      positionFountainBox(current, box);
      current.updateFaces(box.faces ?? {});
    }
    const selected = view.placements.find(
      ({ placementId }) => placementId === view.selectedId,
    );
    const resized =
      view.preview &&
      !view.preview.failure &&
      view.preview.box.placementId === view.selectedId
        ? view.preview.box
        : selected;
    handles.show(view.tool === "move" ? resized : undefined);
    if (view.preview) {
      ghost ??= create(view.preview.box, true);
      ghost.object.visible = true;
      positionFountainBox(ghost, view.preview.box);
      ghost.setGhostState(view.preview.failure ? "invalid" : "valid");
    } else if (ghost) {
      ghost.object.visible = false;
    }
    scene.updateMatrixWorld(true);
  }

  function hit(ray: Raycaster, ignore?: string): FountainHit | null {
    const targets = [...boxes.entries()]
      .filter(([id]) => id !== ignore)
      .map(([, mesh]) => mesh.object.children[0]);
    const surface = ray.intersectObjects([floor, ...targets], false)[0];
    if (!surface) return null;
    const cell = (v: number) => Math.round(v / SCALE);
    if (surface.object === floor)
      return {
        drop: {
          origin: { x: cell(surface.point.x), y: 0, z: cell(surface.point.z) },
          normal: UP,
        },
      };
    if (!surface.face) return null;
    const normal = surface.face.normal
      .clone()
      .transformDirection(surface.object.matrixWorld)
      .round();
    const adjacent = surface.point
      .clone()
      .addScaledVector(normal, SCALE * 0.05);
    return {
      placementId: surface.object.userData.placementId as string,
      face: WORKSHOP_FACES[surface.face.materialIndex],
      point: surface.uv && { x: surface.uv.x, y: 1 - surface.uv.y },
      drop: {
        origin: {
          x: cell(adjacent.x),
          y: cell(adjacent.y),
          z: cell(adjacent.z),
        },
        normal,
      },
    };
  }

  return {
    sync,
    hit,
    handles,
    dispose() {
      for (const mesh of boxes.values()) mesh.dispose();
      ghost?.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      handles.dispose();
    },
  };
}
