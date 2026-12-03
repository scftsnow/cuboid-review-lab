import {
  BoxGeometry,
  DoubleSide,
  GridHelper,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type PerspectiveCamera,
  type Raycaster,
  type Scene,
} from "three";
import { FOUNTAIN_GRID } from "../geometry/fountainBuild";
import { rotatedSize } from "../geometry/assemblyPlacement";
import { WORKSHOP_FACES } from "../progress/workshopParts";
import type { FountainBox } from "./fountainDraftStorage";
import type {
  FountainAxis,
  FountainBuildView,
  FountainHit,
} from "./fountainInteraction";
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
const HANDLE_AXES: readonly FountainAxis[] = ["x", "y", "z", "corner"];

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

  const handles = new Group();
  handles.visible = false;
  const handleGeometry = new BoxGeometry(0.105, 0.105, 0.105);
  const handleMaterial = new MeshBasicMaterial({
    color: 0x237ad3,
    depthTest: false,
    depthWrite: false,
  });
  const handleObjects = HANDLE_AXES.map((axis) => {
    const mesh = new Mesh(handleGeometry, handleMaterial);
    mesh.userData.resizeAxis = axis;
    mesh.renderOrder = 3;
    handles.add(mesh);
    return mesh;
  });
  scene.add(handles);

  const boxes = new Map<string, FountainPartMesh>();
  let selectedId: string | null = null;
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

  function showHandles(box: FountainBox | undefined) {
    const size = box && rotatedSize(box.size, box.rotation);
    handles.visible = !!size;
    if (!box || !size) return;
    const { x, y, z } = box.origin;
    const lo = new Vector3(x - 0.5, y - 0.5, z - 0.5);
    const hi = lo.clone().add(new Vector3(size.width, size.height, size.depth));
    const mid = lo.clone().lerp(hi, 0.5);
    const points = [
      new Vector3(hi.x, mid.y, hi.z),
      new Vector3(mid.x, hi.y, hi.z),
      new Vector3(hi.x, mid.y, mid.z),
      hi,
    ];
    handleObjects.forEach((mesh, index) =>
      mesh.position.copy(points[index]).multiplyScalar(SCALE),
    );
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
    selectedId = view.selectedId;
    showHandles(
      view.tool === "move"
        ? view.placements.find(({ placementId }) => placementId === selectedId)
        : undefined,
    );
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

  function projectedAxis(
    axis: FountainAxis,
    point: Vector3,
    camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
  ) {
    const direction = {
      x: new Vector3(1, 0, 0),
      y: new Vector3(0, 1, 0),
      z: new Vector3(0, 0, 1),
      corner: new Vector3(1, 1, 1),
    }[axis];
    const pixels = point
      .clone()
      .addScaledVector(direction, SCALE)
      .project(camera)
      .sub(point.clone().project(camera));
    return {
      x: (pixels.x * canvas.clientWidth) / 2,
      y: (-pixels.y * canvas.clientHeight) / 2,
    };
  }

  function hit(
    ray: Raycaster,
    camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
    ignore?: string,
  ): FountainHit | null {
    if (!ignore && selectedId && handles.visible) {
      const control = ray.intersectObjects(handleObjects, false)[0];
      if (control) {
        const axis = control.object.userData.resizeAxis as FountainAxis;
        return {
          placementId: selectedId,
          resize: {
            axis,
            pixels: projectedAxis(axis, control.point, camera, canvas),
          },
        };
      }
    }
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
    dispose() {
      for (const mesh of boxes.values()) mesh.dispose();
      ghost?.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      handleGeometry.dispose();
      handleMaterial.dispose();
    },
  };
}
