import {
  CanvasTexture,
  Group,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from "three";
import { rotatedSize } from "../geometry/assemblyPlacement";
import type { FountainBox } from "./fountainDraftStorage";
import type { FountainCorner, FountainHit } from "./fountainInteraction";
import { FOUNTAIN_PART_SCALE as SCALE } from "./fountainPartMesh";

const CORNERS: readonly FountainCorner[] = [
  { x: -1, z: -1 },
  { x: -1, z: 1 },
  { x: 1, z: -1 },
  { x: 1, z: 1 },
];
const MARKER_PIXELS = 17;
const TOUCH_RADIUS = 22;

function markerTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    for (const [radius, color] of [
      [23, "#15263a"],
      [20, "#fff"],
      [15, "#1469cd"],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(24, 24, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function createFountainCornerHandles(scene: Scene) {
  const group = new Group();
  const texture = markerTexture();
  const material = new SpriteMaterial({
    map: texture,
    sizeAttenuation: false,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const markers = CORNERS.map((corner) => {
    const marker = new Sprite(material);
    marker.renderOrder = 3;
    group.add(marker);
    return { marker, corner };
  });
  scene.add(group);
  group.visible = false;
  let placementId: string | undefined;

  function show(box: FountainBox | undefined) {
    const size = box && rotatedSize(box.size, box.rotation);
    group.visible = !!size;
    placementId = box?.placementId;
    if (!box || !size) return;
    for (const { marker, corner } of markers) {
      marker.position
        .set(
          box.origin.x - 0.5 + (corner.x > 0 ? size.width : 0),
          box.origin.y - 0.5 + size.height,
          box.origin.z - 0.5 + (corner.z > 0 ? size.depth : 0),
        )
        .multiplyScalar(SCALE);
    }
  }

  function resize(camera: PerspectiveCamera, viewportHeight: number) {
    const scale =
      (2 * Math.tan((camera.fov * Math.PI) / 360) * MARKER_PIXELS) /
      viewportHeight;
    for (const { marker } of markers) marker.scale.setScalar(scale);
  }

  function hit(
    x: number,
    y: number,
    width: number,
    height: number,
    camera: PerspectiveCamera,
  ): FountainHit | null {
    if (!group.visible || !placementId) return null;
    let closest: FountainHit | null = null;
    let distance = TOUCH_RADIUS;
    const project = (point: Vector3) => {
      const ndc = point.project(camera);
      return {
        x: ((ndc.x + 1) * width) / 2,
        y: ((1 - ndc.y) * height) / 2,
        z: ndc.z,
      };
    };
    const projected = markers.map(({ marker, corner }) => ({
      marker,
      corner,
      from: project(marker.position.clone()),
    }));
    for (const { marker, corner, from } of projected) {
      const radius = Math.hypot(from.x - x, from.y - y);
      if (from.z < -1 || from.z > 1 || radius >= distance) continue;
      const spacing = Math.min(
        ...projected
          .filter((other) => other.marker !== marker)
          .map((other) =>
            Math.hypot(other.from.x - from.x, other.from.y - from.y),
          ),
      );
      if (radius >= Math.max(MARKER_PIXELS / 2, spacing * 0.44)) continue;

      const outward = project(
        marker.position
          .clone()
          .add(new Vector3(corner.x, 1, corner.z).multiplyScalar(SCALE)),
      );
      const up = project(marker.position.clone().add(new Vector3(0, SCALE, 0)));
      const vertical = Math.hypot(up.x - from.x, up.y - from.y);
      const outwardLength = Math.hypot(outward.x - from.x, outward.y - from.y);
      // The front diagonal can point toward the camera, making it too short on screen.
      const endpoint = outwardLength >= vertical * 0.65 ? outward : up;
      const length = Math.hypot(endpoint.x - from.x, endpoint.y - from.y);
      const pixels =
        length > 1
          ? {
              x: (endpoint.x - from.x) * Math.max(1, 14 / length),
              y: (endpoint.y - from.y) * Math.max(1, 14 / length),
            }
          : { x: 0, y: -14 };
      distance = radius;
      closest = { placementId, resize: { ...corner, pixels } };
    }
    return closest;
  }

  return {
    show,
    resize,
    hit,
    dispose() {
      group.removeFromParent();
      material.dispose();
      texture.dispose();
    },
  };
}
