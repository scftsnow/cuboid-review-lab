import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from "three";

export function createVillageNameTag(name: string, headY: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 104;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("VILLAGE_NAME_CANVAS_UNAVAILABLE");
  ctx.font = '800 52px "Malgun Gothic", sans-serif';
  const width = Math.min(490, Math.max(118, ctx.measureText(name).width + 52));
  ctx.fillStyle = "#213b34ed";
  ctx.fillRect((512 - width) / 2, 8, width, 88);
  ctx.strokeStyle = "#f9dfaa";
  ctx.lineWidth = 4;
  ctx.strokeRect((512 - width) / 2 + 2, 10, width - 4, 84);
  ctx.fillStyle = "#fff2d6";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, 256, 53, width - 34);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({
    map,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const label = new Sprite(material);
  label.renderOrder = 10;
  label.position.set(0, headY + 0.48, 0);
  label.scale.set(2.36, 0.48, 1);

  function dispose() {
    label.removeFromParent();
    map.dispose();
    material.dispose();
  }

  return { label, dispose };
}
