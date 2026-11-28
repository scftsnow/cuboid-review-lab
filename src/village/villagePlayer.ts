import { Group } from "three";
import type { AvatarId } from "../classroom/avatarChoices";
import { loadAvatar } from "./villageAvatar";
import { entrance } from "./villageTerrain";

export async function createVillagePlayer() {
  let avatar = await loadAvatar();
  const root = new Group();
  root.position.set(entrance.x, 0, entrance.z);
  root.rotation.y = Math.PI;
  let disposed = false;

  function placeModel() {
    avatar.root.position.set(0, 0, 0);
    avatar.root.rotation.y = 0;
    root.add(avatar.root);
  }
  placeModel();

  async function select(avatarId: AvatarId) {
    if (avatarId === "hero") return;
    const next = await loadAvatar(avatarId);
    if (disposed) {
      next.dispose();
      return;
    }
    avatar.root.removeFromParent();
    avatar.dispose();
    avatar = next;
    placeModel();
  }

  function moveToClassSpawn(index: number) {
    const row = Math.floor(index / 5);
    root.position.set(0, 0, entrance.z - Math.min(4, row) * 1.25);
    return 0;
  }

  function dispose() {
    disposed = true;
    avatar.dispose();
  }

  return {
    root,
    select,
    moveToClassSpawn,
    dispose,
    get headY() {
      return avatar.headY;
    },
    animate: (moving: boolean, dt: number) => avatar.animate(moving, dt),
  };
}
