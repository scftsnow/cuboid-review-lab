import { PerspectiveCamera, Vector3 } from "three";
import { benchSurface } from "./workshopRoom";

type ViewMode = "outdoors" | "room" | "study";

export function createVillageCamera() {
  const camera = new PerspectiveCamera(43, 1, 0.1, 220);
  const target = new Vector3();
  const travelFrom = new Vector3();
  const lookFrom = new Vector3();
  const nextPosition = new Vector3();
  const nextTarget = new Vector3();

  function resize(width: number, height: number, inOverview: boolean) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!inOverview) return;
    if (camera.aspect < 1) {
      const scale = Math.min(1.3, Math.max(1, 0.85 / camera.aspect));
      camera.position.set(51, 44, 76).multiplyScalar(scale);
      target.set(0, 0, 0);
    } else {
      camera.position.set(50, 40, 65);
      target.set(-10.2, 0.15, 4.25);
    }
    camera.lookAt(target);
  }

  function begin() {
    travelFrom.copy(camera.position);
    lookFrom.copy(target);
  }

  function destinations(player: Vector3, yaw: number, mode: ViewMode) {
    if (mode === "study") {
      nextPosition.set(0.9, 3.65, benchSurface.z + 4.5);
      nextTarget.set(
        camera.aspect > 1 ? 1.17 : 0.09,
        camera.aspect > 1 ? 1.9 : 1.05,
        benchSurface.z,
      );
      return;
    }

    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const indoor = mode === "room";
    const clearance = roomClearance(player, forwardX, forwardZ);
    const distance = indoor ? clearance.distance : 6.05;
    const height = indoor ? 3.1 + distance * 0.46 : 4.12;
    let lookAhead = 3.5;
    if (indoor) {
      lookAhead = clearance.frontLimited ? 4.6 : Math.min(4.6, distance * 0.75);
    }
    nextPosition.set(
      player.x - forwardX * distance,
      height,
      player.z - forwardZ * distance,
    );
    nextTarget.set(
      player.x + forwardX * lookAhead,
      indoor ? 1.05 : 1.53,
      player.z + forwardZ * lookAhead,
    );
  }

  function update(
    player: Vector3,
    yaw: number,
    mode: ViewMode,
    progress: number,
  ) {
    destinations(player, yaw, mode);
    if (progress < 1) {
      const eased = progress * progress * (3 - 2 * progress);
      camera.position.lerpVectors(travelFrom, nextPosition, eased);
      target.lerpVectors(lookFrom, nextTarget, eased);
    } else {
      camera.position.copy(nextPosition);
      target.copy(nextTarget);
    }
    camera.lookAt(target);
  }

  return { camera, resize, begin, update };
}

function roomClearance(player: Vector3, forwardX: number, forwardZ: number) {
  const backX = -forwardX;
  const backZ = -forwardZ;
  const side =
    Math.abs(backX) < 0.0001
      ? Infinity
      : ((backX > 0 ? 5.16 : -5.16) - player.x) / backX;
  const back = backZ < -0.0001 ? (-5.12 - player.z) / backZ : Infinity;
  const front = backZ > 0.0001 ? (5.13 - player.z) / backZ : Infinity;
  const limit = Math.min(6.4, side, back, front);
  return {
    distance: Math.max(0.2, limit),
    frontLimited: front <= limit && front < 6.4,
  };
}
