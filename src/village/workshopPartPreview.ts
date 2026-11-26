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
  Scene,
} from "three";
import {
  WORKSHOP_FACES,
  type BoxDimensions,
  type WorkshopFaces,
} from "../progress/workshopParts";
import { drawWorkshopFace } from "./workshopFacePainting";

const FACE_TEXTURE_SIZE = 256;
const PART_SCALE = 0.3;
const OUTLINE_COLOR = 0x243c36;

export function createWorkshopPartPreview(
  dimensions: BoxDimensions,
  faces: WorkshopFaces,
): { source: Scene; dispose: () => void } {
  const source = new Scene();
  const group = new Group();
  const geometry = new BoxGeometry(
    dimensions.width * PART_SCALE,
    dimensions.height * PART_SCALE,
    dimensions.depth * PART_SCALE,
  );
  const outlineGeometry = new EdgesGeometry(geometry);
  const textures = WORKSHOP_FACES.map((face) => {
    const canvas = document.createElement("canvas");
    canvas.width = FACE_TEXTURE_SIZE;
    canvas.height = FACE_TEXTURE_SIZE;
    drawWorkshopFace(canvas, faces[face]);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  });
  const faceMaterials = textures.map(
    (texture) => new MeshBasicMaterial({ map: texture }),
  );
  const outlineMaterial = new LineBasicMaterial({ color: OUTLINE_COLOR });

  group.add(
    new Mesh(geometry, faceMaterials),
    new LineSegments(outlineGeometry, outlineMaterial),
  );
  source.add(group);

  return {
    source,
    dispose() {
      for (const texture of textures) texture.dispose();
      for (const material of faceMaterials) material.dispose();
      outlineMaterial.dispose();
      outlineGeometry.dispose();
      geometry.dispose();
    },
  };
}
