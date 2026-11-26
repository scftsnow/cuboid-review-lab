import {
  BoxGeometry,
  CanvasTexture,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
} from "three";
import {
  WORKSHOP_FACES,
  type WorkshopFaceDesign,
  type WorkshopFaces,
  type WorkshopPart,
} from "../progress/workshopParts";
import { drawWorkshopFace } from "./workshopFacePainting";

export const FOUNTAIN_PART_SCALE = 0.3;

export type FountainGhostState = "valid" | "invalid";

export type FountainPlacement = {
  x: number;
  y: number;
  z: number;
  quarterTurn: 0 | 1 | 2 | 3;
};

export type FountainPartMesh = {
  object: Group;
  updateFaces: (next: WorkshopFaces) => void;
  setGhostState: (state: FountainGhostState) => void;
  dispose: () => void;
};

const FACE_TEXTURE_SIZE = 256;
const GHOST_OPACITY = 0.45;
const VALID_GHOST_COLOR = 0x9ce8c9;
const INVALID_GHOST_COLOR = 0xff8f87;
const PLACED_OUTLINE_COLOR = 0x243c36;
const VALID_OUTLINE_COLOR = 0x2f7d63;
const INVALID_OUTLINE_COLOR = 0x9b3b36;

function assertPart(part: WorkshopPart): void {
  if (!part || typeof part.id !== "string" || part.id.length === 0) {
    throw new Error("FOUNTAIN_PART_INVALID");
  }
  const { width, height, depth } = part.dimensions ?? {};
  for (const length of [width, height, depth]) {
    if (
      typeof length !== "number" ||
      !Number.isInteger(length) ||
      length < 1 ||
      length > 6
    ) {
      throw new Error("FOUNTAIN_PART_INVALID");
    }
  }
}

function faceKey(design?: WorkshopFaceDesign): string {
  if (!design) return "null";
  return JSON.stringify([
    design.color,
    design.strokes.map((stroke) => [
      stroke.color,
      stroke.points.map((point) => [point.x, point.y]),
    ]),
  ]);
}

export function createFountainPartMesh(
  part: WorkshopPart,
  mode: "placed" | "ghost",
): FountainPartMesh {
  assertPart(part);

  const { width, height, depth } = part.dimensions;
  const faces = part.faces ?? {};
  const ghost = mode === "ghost";
  const geometry = new BoxGeometry(
    width * FOUNTAIN_PART_SCALE,
    height * FOUNTAIN_PART_SCALE,
    depth * FOUNTAIN_PART_SCALE,
  );
  const outlineGeometry = new EdgesGeometry(geometry);
  const canvases = WORKSHOP_FACES.map((face) => {
    const canvas = document.createElement("canvas");
    canvas.width = FACE_TEXTURE_SIZE;
    canvas.height = FACE_TEXTURE_SIZE;
    drawWorkshopFace(canvas, faces[face]);
    return canvas;
  });
  const currentKeys = WORKSHOP_FACES.map((face) => faceKey(faces[face]));
  const textures = canvases.map((canvas) => {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  });
  const faceMaterials = textures.map(
    (texture) =>
      new MeshBasicMaterial({
        map: texture,
        color: ghost ? VALID_GHOST_COLOR : 0xffffff,
        transparent: ghost,
        opacity: ghost ? GHOST_OPACITY : 1,
        depthWrite: !ghost,
      }),
  );
  const outlineMaterial = new LineBasicMaterial({
    color: ghost ? VALID_OUTLINE_COLOR : PLACED_OUTLINE_COLOR,
    transparent: ghost,
    opacity: ghost ? GHOST_OPACITY : 1,
    depthWrite: !ghost,
  });
  const object = new Group();
  object.add(
    new Mesh(geometry, faceMaterials),
    new LineSegments(outlineGeometry, outlineMaterial),
  );

  let ghostState: FountainGhostState = "valid";

  return {
    object,
    updateFaces(next) {
      WORKSHOP_FACES.forEach((face, index) => {
        const key = faceKey(next[face]);
        if (key === currentKeys[index]) return;
        const canvas = canvases[index];
        if (!canvas) return;
        drawWorkshopFace(canvas, next[face]);
        const texture = textures[index];
        if (texture) texture.needsUpdate = true;
        currentKeys[index] = key;
      });
    },
    setGhostState(state) {
      if (!ghost || state === ghostState) return;
      ghostState = state;
      const tint = state === "valid" ? VALID_GHOST_COLOR : INVALID_GHOST_COLOR;
      const outline =
        state === "valid" ? VALID_OUTLINE_COLOR : INVALID_OUTLINE_COLOR;
      for (const material of faceMaterials) material.color.setHex(tint);
      outlineMaterial.color.setHex(outline);
    },
    dispose() {
      for (const texture of textures) texture.dispose();
      for (const material of faceMaterials) material.dispose();
      outlineMaterial.dispose();
      outlineGeometry.dispose();
      geometry.dispose();
    },
  };
}

export function applyFountainPartPlacement(
  mesh: FountainPartMesh,
  placement: FountainPlacement,
): void {
  const { x, y, z, quarterTurn } = placement ?? {};
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(z) ||
    (quarterTurn !== 0 &&
      quarterTurn !== 1 &&
      quarterTurn !== 2 &&
      quarterTurn !== 3)
  ) {
    throw new Error("FOUNTAIN_PLACEMENT_INVALID");
  }
  mesh.object.position.set(
    x * FOUNTAIN_PART_SCALE,
    y * FOUNTAIN_PART_SCALE,
    z * FOUNTAIN_PART_SCALE,
  );
  mesh.object.rotation.y = quarterTurn * (Math.PI / 2);
}
