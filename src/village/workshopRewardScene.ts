import {
  AdditiveBlending,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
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

const FACE_SHADES = [0.72, 0.8, 1, 0.52, 0.9, 0.62] as const;
const GOLD_RED = 255;
const GOLD_GREEN = 202;
const GOLD_BLUE = 74;

function makeGoldFaces(
  object: Mesh["parent"],
  textures: CanvasTexture[],
): void {
  if (object === null) return;
  for (const child of object.children) {
    if (!(child instanceof Mesh)) continue;
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    materials.forEach((material, index) => {
      if (!(material instanceof MeshBasicMaterial)) return;
      const source = material.map?.image;
      if (!(source instanceof HTMLCanvasElement)) return;
      const canvas = document.createElement("canvas");
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("WORKSHOP_REWARD_FACE_UNAVAILABLE");
      context.drawImage(source, 0, 0);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const shade = FACE_SHADES[index % FACE_SHADES.length];
      for (let offset = 0; offset < image.data.length; offset += 4) {
        const luminance =
          (image.data[offset] * 0.2126 +
            image.data[offset + 1] * 0.7152 +
            image.data[offset + 2] * 0.0722) /
          255;
        const tone = (0.48 + luminance * 0.52) * shade;
        image.data[offset] = Math.round(GOLD_RED * tone);
        image.data[offset + 1] = Math.round(GOLD_GREEN * tone);
        image.data[offset + 2] = Math.round(GOLD_BLUE * tone);
      }
      context.putImageData(image, 0, 0);
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      material.map = texture;
      material.needsUpdate = true;
      textures.push(texture);
    });
  }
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
  const goldTextures: CanvasTexture[] = [];

  const boxes = parts.map((part) => {
    const { width, height, depth } = part.dimensions;
    const size = width * FOUNTAIN_PART_SCALE;
    const x = left + size / 2;
    const y = (height * FOUNTAIN_PART_SCALE) / 2 - WORKSHOP_DISPLAY_LIFT;
    const box = createFountainPartMesh(part, 0xffcf66);
    makeGoldFaces(box.object, goldTextures);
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
      goldTextures.forEach((texture) => texture.dispose());
      glowMaterial.dispose();
      map.dispose();
    },
  };
}
