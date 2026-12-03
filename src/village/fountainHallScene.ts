import {
  Box3,
  Color,
  Group,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector3,
} from "three";
import type { ClassroomWorkDetail } from "../classroom/classroomWorkContract";
import { draftFromWork } from "./fountainDraftStorage";
import {
  createFountainPartMesh,
  positionFountainBox,
  type FountainPartMesh,
} from "./fountainPartMesh";

export function createFountainHallScene() {
  const scene = new Scene();
  scene.background = new Color(0xf5efe1);
  const camera = new PerspectiveCamera(42, 1, 0.01, 100);
  const turntable = new Group();
  scene.add(turntable);
  let meshes: FountainPartMesh[] = [];
  let radius = 0;
  let manuallyTurned = false;

  function fit() {
    const vertical = (camera.fov * Math.PI) / 360;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    const distance = (radius / Math.sin(Math.min(vertical, horizontal))) * 1.12;
    camera.position.set(0, radius * 0.18, Math.max(1, distance));
    camera.lookAt(0, 0, 0);
  }

  function clear() {
    for (const mesh of meshes) mesh.dispose();
    meshes = [];
    turntable.clear();
  }

  return {
    scene,
    camera,
    show(work: ClassroomWorkDetail | null) {
      clear();
      radius = 0;
      manuallyTurned = false;
      turntable.rotation.set(0, 0, 0);
      if (!work) return;
      const model = new Group();
      for (const item of draftFromWork(work).placements) {
        const mesh = createFountainPartMesh({
          id: item.partId,
          dimensions: { width: 1, height: 1, depth: 1 },
          faces: item.faces,
        });
        positionFountainBox(mesh, item);
        meshes.push(mesh);
        model.add(mesh.object);
      }
      const bounds = new Box3().setFromObject(model);
      if (bounds.isEmpty()) return;
      radius = Math.max(0.5, bounds.getBoundingSphere(new Sphere()).radius);
      model.position.sub(bounds.getCenter(new Vector3()));
      turntable.add(model);
      fit();
    },
    resize(aspect: number) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      fit();
    },
    zoom(step: number) {
      camera.zoom = 1.13 ** step;
      camera.updateProjectionMatrix();
    },
    rotate(dx: number, dy: number) {
      manuallyTurned = true;
      turntable.rotation.y += dx * 0.012;
      turntable.rotation.x = Math.max(
        -1.1,
        Math.min(1.1, turntable.rotation.x + dy * 0.01),
      );
    },
    tick(elapsed: number) {
      if (!manuallyTurned) turntable.rotation.y += elapsed * 0.22;
    },
    dispose: clear,
  };
}
