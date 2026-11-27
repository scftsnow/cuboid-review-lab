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
import { WORKSHOP_FACES, type WorkshopPart } from "../progress/workshopParts";
import { drawWorkshopFace } from "./workshopFacePainting";

export const FOUNTAIN_PART_SCALE = 0.3;

export type FountainPlacement = {
  x: number;
  y: number;
  z: number;
  quarterTurn: 0 | 1 | 2 | 3;
};

export type FountainPartMesh = {
  object: Group;
  dispose: () => void;
};

const FACE_TEXTURE_SIZE = 256;
const PLACED_OUTLINE_COLOR = 0x243c36;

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

export function createFountainPartMesh(part: WorkshopPart): FountainPartMesh {
  assertPart(part);

  const { width, height, depth } = part.dimensions;
  const faces = part.faces ?? {};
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
  const textures = canvases.map((canvas) => {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  });
  const faceMaterials = textures.map(
    (texture) => new MeshBasicMaterial({ map: texture }),
  );
  const outlineMaterial = new LineBasicMaterial({
    color: PLACED_OUTLINE_COLOR,
  });
  const object = new Group();
  object.add(
    new Mesh(geometry, faceMaterials),
    new LineSegments(outlineGeometry, outlineMaterial),
  );

  return {
    object,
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
