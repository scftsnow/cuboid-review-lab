import { MathUtils, type Object3D } from "three";

type WalkArea = (x: number, z: number) => boolean;

export const VILLAGE_WALK_SPEED = 8;

export function createVillageMotion(player: Object3D) {
  let steer = 0;
  let drive = 0;
  let turnSpeed = 0;
  let travelSpeed = 0;

  function input(x: number, z: number) {
    steer = x;
    drive = -z;
    if (x === 0 && z === 0) {
      turnSpeed = 0;
      travelSpeed = 0;
    }
  }

  function step(dt: number, canWalk: WalkArea) {
    if (!dt || (steer === 0 && drive === 0)) return false;

    turnSpeed = MathUtils.damp(turnSpeed, -steer * 2.65, 13, dt);
    travelSpeed = MathUtils.damp(
      travelSpeed,
      drive * VILLAGE_WALK_SPEED,
      16,
      dt,
    );
    player.rotation.y += turnSpeed * dt;
    const yaw = player.rotation.y;
    const stride = travelSpeed * dt;
    const position = player.position;
    const fromX = position.x;
    const fromZ = position.z;
    const nextX = fromX + Math.sin(yaw) * stride;
    const nextZ = fromZ + Math.cos(yaw) * stride;
    if (canWalk(nextX, fromZ)) position.x = nextX;
    if (canWalk(position.x, nextZ)) position.z = nextZ;
    return (
      Math.abs(turnSpeed) > 0.14 || position.x !== fromX || position.z !== fromZ
    );
  }

  return { input, step };
}
