import {
  AnimationMixer,
  Box3,
  Group,
  type AnimationAction,
  type Mesh,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AVATARS, getAvatar, type AvatarId } from "../classroom/avatarChoices";
import { villageAsset } from "./villageAssets";
import { entrance } from "./villageTerrain";

export async function loadAvatar(avatarId?: AvatarId) {
  const appearance = getAvatar(avatarId) ?? AVATARS[0];
  const gltf = await new GLTFLoader().loadAsync(
    villageAsset(`${appearance.model}.glb`),
  );
  const model = gltf.scene;
  const bounds = new Box3().setFromObject(model, true);
  const rig = new Group();
  rig.add(model);
  let headY = bounds.max.y;
  if ("targetHeight" in appearance) {
    headY = appearance.targetHeight;
    const scale = headY / (bounds.max.y - bounds.min.y);
    rig.scale.setScalar(scale);
    rig.position.y = -bounds.min.y * scale;
  }
  model.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
  });
  const root = new Group();
  root.position.set(entrance.x, 0, entrance.z);
  root.rotation.y = Math.PI;
  root.add(rig);

  const mixer = new AnimationMixer(model);
  const clips = Object.fromEntries(
    gltf.animations.map((clip) => [
      clip.name.toLowerCase(),
      mixer.clipAction(clip),
    ]),
  );
  const idle = clips.idle;
  const walk = clips.walk;
  if (!idle || !walk) throw new Error("VILLAGE_AVATAR_ANIMATIONS_MISSING");
  walk.setEffectiveTimeScale(1.5);
  let active: AnimationAction = idle.play();

  function animate(moving: boolean, dt: number) {
    const next = moving ? walk : idle;
    if (next !== active) {
      active.fadeOut(0.17);
      next.reset().fadeIn(0.17).play();
      active = next;
    }
    mixer.update(dt);
  }

  function dispose() {
    mixer.stopAllAction();
    model.traverse((child) => {
      const mesh = child as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const material of materials) {
        if ("map" in material)
          (material.map as { dispose(): void } | null)?.dispose();
        material.dispose();
      }
    });
  }

  return { root, headY, animate, dispose };
}
