import {
  AdditiveBlending,
  CanvasTexture,
  Scene,
  Sprite,
  SpriteMaterial,
} from "three";
import type { WorkshopPart } from "../progress/workshopParts";
import {
  createFountainPartMesh,
  FOUNTAIN_PART_SCALE,
} from "./fountainPartMesh";
import { WORKSHOP_DISPLAY_LIFT } from "./workshopModel";

function makeGlow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("WORKSHOP_REWARD_GLOW_UNAVAILABLE");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255, 232, 164, 0.94)");
  gradient.addColorStop(0.5, "rgba(255, 187, 57, 0.58)");
  gradient.addColorStop(1, "rgba(255, 154, 34, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

export function createWorkshopRewardScene(parts: readonly WorkshopPart[]) {
  const gap = 0.42;
  const width = parts.reduce(
    (total, part) => total + part.dimensions.width * FOUNTAIN_PART_SCALE,
    gap * Math.max(0, parts.length - 1),
  );
  const source = new Scene();
  const map = makeGlow();
  const glowMaterial = new SpriteMaterial({
    map,
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
  let left = -width / 2;

  const boxes = parts.map((part) => {
    const { width, height, depth } = part.dimensions;
    const size = width * FOUNTAIN_PART_SCALE;
    const x = left + size / 2;
    const y = (height * FOUNTAIN_PART_SCALE) / 2 - WORKSHOP_DISPLAY_LIFT;
    const box = createFountainPartMesh(part, 0xffcf66);
    box.object.position.set(x, y, 0.12);
    box.object.rotation.y = -0.3;
    const halo = new Sprite(glowMaterial);
    halo.position.set(x, y + 0.1, -(depth * FOUNTAIN_PART_SCALE) / 2);
    halo.scale.set(size + 0.8, height * FOUNTAIN_PART_SCALE + 0.78, 1);
    source.add(box.object, halo);
    left += size + gap;
    return box;
  });

  return {
    source,
    dispose() {
      boxes.forEach((box) => box.dispose());
      glowMaterial.dispose();
      map.dispose();
    },
  };
}
