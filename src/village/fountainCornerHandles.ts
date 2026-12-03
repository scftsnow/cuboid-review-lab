import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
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

const SIDES = [-1, 1] as const;
const CORNERS: readonly FountainCorner[] = SIDES.flatMap((x) =>
  SIDES.flatMap((y) => SIDES.map((z) => ({ x, y, z }))),
);
const MARKER_PIXELS = 17;
const TOUCH_RADIUS = 22;
type ScreenPoint = { x: number; y: number; z: number };

function toScreen(
  point: Vector3,
  camera: PerspectiveCamera,
  width: number,
  height: number,
): ScreenPoint {
  const ndc = point.clone().project(camera);
  return {
    x: ((ndc.x + 1) * width) / 2,
    y: ((1 - ndc.y) * height) / 2,
    z: ndc.z,
  };
}

function separateNearbyCorners(points: ScreenPoint[]) {
  const gap = MARKER_PIXELS + 3;
  for (let pass = 0; pass < 7; pass++) {
    for (const [index, first] of points.entries()) {
      for (const second of points.slice(index + 1)) {
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= gap) continue;
        const shift = (gap - distance) / 2;
        const x = distance > 0.01 ? (shift * dx) / distance : shift;
        const y = distance > 0.01 ? (shift * dy) / distance : 0;
        first.x -= x;
        first.y -= y;
        second.x += x;
        second.y += y;
      }
    }
  }
}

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
    return { marker, corner, anchor: new Vector3() };
  });
  const leaders = new BufferGeometry();
  const positions = new Float32BufferAttribute(
    new Float32Array(CORNERS.length * 6),
    3,
  );
  leaders.setAttribute("position", positions);
  const leaderMaterial = new LineBasicMaterial({
    color: 0x526779,
    depthTest: false,
    depthWrite: false,
  });
  const lines = new LineSegments(leaders, leaderMaterial);
  lines.frustumCulled = false;
  lines.renderOrder = 2;
  group.add(lines);
  scene.add(group);
  group.visible = false;
  let placementId: string | undefined;

  function show(box: FountainBox | undefined) {
    const size = box && rotatedSize(box.size, box.rotation);
    group.visible = !!size;
    placementId = box?.placementId;
    if (!box || !size) return;
    for (const { anchor, corner } of markers) {
      anchor
        .set(
          box.origin.x - 0.5 + (corner.x > 0 ? size.width : 0),
          box.origin.y - 0.5 + (corner.y > 0 ? size.height : 0),
          box.origin.z - 0.5 + (corner.z > 0 ? size.depth : 0),
        )
        .multiplyScalar(SCALE);
    }
  }

  function update(camera: PerspectiveCamera, width: number, height: number) {
    if (!group.visible) return;
    const scale =
      (2 * Math.tan((camera.fov * Math.PI) / 360) * MARKER_PIXELS) / height;
    const points = markers.map(({ anchor }) =>
      toScreen(anchor, camera, width, height),
    );
    separateNearbyCorners(points);
    for (const [index, { marker, anchor }] of markers.entries()) {
      const { x, y, z } = points[index];
      marker.position
        .set((x * 2) / width - 1, 1 - (y * 2) / height, z)
        .unproject(camera);
      marker.scale.setScalar(scale);
      positions.setXYZ(index * 2, anchor.x, anchor.y, anchor.z);
      positions.setXYZ(
        index * 2 + 1,
        marker.position.x,
        marker.position.y,
        marker.position.z,
      );
    }
    positions.needsUpdate = true;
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
    const project = (point: Vector3) => toScreen(point, camera, width, height);
    const projected = markers.map(({ marker, corner, anchor }) => ({
      marker,
      corner,
      anchor,
      from: project(marker.position),
    }));
    for (const { marker, corner, anchor, from } of projected) {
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

      const origin = project(anchor);
      const outward = project(
        anchor
          .clone()
          .add(new Vector3(corner.x, corner.y, corner.z).multiplyScalar(SCALE)),
      );
      const vertical = project(
        anchor.clone().add(new Vector3(0, corner.y * SCALE, 0)),
      );
      const verticalLength = Math.hypot(
        vertical.x - origin.x,
        vertical.y - origin.y,
      );
      const outwardLength = Math.hypot(
        outward.x - origin.x,
        outward.y - origin.y,
      );
      // Near the camera diagonal, use the visible vertical drag direction.
      const endpoint =
        outwardLength >= verticalLength * 0.65 ? outward : vertical;
      const length = Math.hypot(endpoint.x - origin.x, endpoint.y - origin.y);
      const pixels =
        length > 1
          ? {
              x: (endpoint.x - origin.x) * Math.max(1, 14 / length),
              y: (endpoint.y - origin.y) * Math.max(1, 14 / length),
            }
          : { x: 0, y: -corner.y * 14 };
      distance = radius;
      closest = { placementId, resize: { ...corner, pixels } };
    }
    return closest;
  }

  return {
    show,
    update,
    hit,
    dispose() {
      group.removeFromParent();
      material.dispose();
      leaders.dispose();
      leaderMaterial.dispose();
      texture.dispose();
    },
  };
}
