import { PerspectiveCamera, Vector3 } from "three";
import { benchSurface } from "./workshopRoom";

type ViewMode = "outdoors" | "room" | "study";

export function createVillageCamera() {
  const camera = new PerspectiveCamera(43, 1, 0.1, 190);
  const target = new Vector3();
  const overviewPosition = new Vector3();
  const overviewTarget = new Vector3();
  const travelFrom = new Vector3();
  const lookFrom = new Vector3();
  const nextPosition = new Vector3();
  const nextTarget = new Vector3();

  function resize(width: number, height: number, inOverview: boolean) {
    camera.aspect = width / height;
    if (camera.aspect < 1) {
      const scale = Math.min(1.3, Math.max(1, 0.85 / camera.aspect));
      overviewPosition.set(37, 34, 55).multiplyScalar(scale);
      overviewTarget.set(0, 0, 0);
    } else {
      overviewPosition.set(36, 29, 46);
      overviewTarget.set(-7.3, 0.15, 3);
    }
    camera.updateProjectionMatrix();
    if (inOverview) {
      camera.position.copy(overviewPosition);
      target.copy(overviewTarget);
      camera.lookAt(target);
    }
  }

  function begin() {
    travelFrom.copy(camera.position);
    lookFrom.copy(target);
  }

  function destinations(player: Vector3, mode: ViewMode) {
    if (mode === "study") {
      nextPosition.set(0.9, 3.65, benchSurface.z + 4.5);
      nextTarget.set(
        camera.aspect > 1 ? 1.17 : 0.09,
        camera.aspect > 1 ? 1.9 : 1.05,
        benchSurface.z,
      );
    } else if (mode === "room") {
      nextPosition.set(player.x * 0.55, 6.05, player.z + 6.4);
      nextTarget.set(player.x * 0.65, 0.85, player.z - 4.6);
    } else {
      nextPosition.set(player.x, 4.12, player.z + 6.05);
      nextTarget.set(player.x, 1.53, player.z - 3.5);
    }
  }

  function update(
    player: Vector3,
    mode: ViewMode,
    progress: number,
    dt: number,
  ) {
    destinations(player, mode);
    if (progress < 1) {
      const eased = progress * progress * (3 - 2 * progress);
      camera.position.lerpVectors(travelFrom, nextPosition, eased);
      target.lerpVectors(lookFrom, nextTarget, eased);
    } else {
      const smoothing = 1 - Math.exp(-dt * 12);
      camera.position.lerp(nextPosition, smoothing);
      target.lerp(nextTarget, smoothing);
    }
    camera.lookAt(target);
  }

  function finish(player: Vector3, mode: ViewMode) {
    destinations(player, mode);
    camera.position.copy(nextPosition);
    target.copy(nextTarget);
    camera.lookAt(target);
  }

  return { camera, resize, begin, update, finish };
}
