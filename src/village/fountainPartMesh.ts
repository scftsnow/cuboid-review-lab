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
import { rotatedSize, type PlacedPart } from "../geometry/assemblyPlacement";
import {
  WORKSHOP_FACES,
  type WorkshopFace,
  type WorkshopFaceDesign,
  type WorkshopFaces,
  type WorkshopPart,
} from "../progress/workshopParts";
import { drawWorkshopFace } from "./workshopFacePainting";

export const FOUNTAIN_PART_SCALE = 0.3;

export type FountainPlacement = {
  x: number;
  y: number;
  z: number;
  quarterTurn: 0 | 1 | 2 | 3;
};

export type FountainPartMode = "placed" | "ghost";
export type FountainGhostState = "valid" | "invalid";

export type FountainPartMesh = {
  object: Group;
  updateFaces: (next: WorkshopFaces) => void;
  setGhostState: (state: FountainGhostState) => void;
  dispose: () => void;
};

const FACE_TEXTURE_SIZE = 256;
const PLACED_OUTLINE_COLOR = 0x243c36;
const GHOST_OPACITY = 0.45;
const GHOST_STYLES: Record<
  FountainGhostState,
  { face: number; outline: number }
> = {
  valid: { face: 0xb8f0d8, outline: 0x2f8f6a },
  invalid: { face: 0xffa3a3, outline: 0xc63f4f },
};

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

function designKey(design?: WorkshopFaceDesign): string {
  return JSON.stringify(design ?? null);
}

export function createFountainPartMesh(
  part: WorkshopPart,
  modeOrOutlineColor: FountainPartMode | number = "placed",
): FountainPartMesh {
  assertPart(part);
  const mode: FountainPartMode =
    typeof modeOrOutlineColor === "number" ? "placed" : modeOrOutlineColor;
  const outlineColor =
    typeof modeOrOutlineColor === "number"
      ? modeOrOutlineColor
      : PLACED_OUTLINE_COLOR;
  if (mode !== "placed" && mode !== "ghost") {
    throw new Error("FOUNTAIN_PART_INVALID");
  }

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
  const currentKeys = new Map<WorkshopFace, string>(
    WORKSHOP_FACES.map((face) => [face, designKey(faces[face])]),
  );
  const textures = canvases.map((canvas) => {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  });
  const faceMaterials = textures.map((texture) =>
    mode === "ghost"
      ? new MeshBasicMaterial({
          map: texture,
          color: GHOST_STYLES.valid.face,
          transparent: true,
          opacity: GHOST_OPACITY,
          depthWrite: false,
        })
      : new MeshBasicMaterial({ map: texture }),
  );
  const outlineMaterial = new LineBasicMaterial(
    mode === "ghost"
      ? {
          color: GHOST_STYLES.valid.outline,
          transparent: true,
          opacity: GHOST_OPACITY,
          depthWrite: false,
        }
      : { color: outlineColor },
  );
  const object = new Group();
  object.add(
    new Mesh(geometry, faceMaterials),
    new LineSegments(outlineGeometry, outlineMaterial),
  );

  return {
    object,
    updateFaces(next) {
      WORKSHOP_FACES.forEach((face, index) => {
        const key = designKey(next[face]);
        if (currentKeys.get(face) === key) return;
        const canvas = canvases[index];
        const texture = textures[index];
        if (!canvas || !texture) return;
        drawWorkshopFace(canvas, next[face]);
        texture.needsUpdate = true;
        currentKeys.set(face, key);
      });
    },
    setGhostState(state) {
      if (mode !== "ghost") return;
      if (state !== "valid" && state !== "invalid") {
        throw new Error("FOUNTAIN_GHOST_STATE_INVALID");
      }
      const style = GHOST_STYLES[state];
      for (const material of faceMaterials) material.color.setHex(style.face);
      outlineMaterial.color.setHex(style.outline);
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

export function positionFountainBox(
  mesh: FountainPartMesh,
  box: PlacedPart,
): void {
  const size = rotatedSize(box.size, box.rotation);
  if (!size) return;
  const { width, height, depth } = box.size;
  const { x, y, z } = box.origin;
  mesh.object.scale.set(width, height, depth);
  mesh.object.rotation.y = box.rotation * (Math.PI / 2);
  mesh.object.position.set(
    (x + (size.width - 1) / 2) * FOUNTAIN_PART_SCALE,
    (y + (size.height - 1) / 2) * FOUNTAIN_PART_SCALE,
    (z + (size.depth - 1) / 2) * FOUNTAIN_PART_SCALE,
  );
}
