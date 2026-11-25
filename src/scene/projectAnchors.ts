import * as THREE from "three";

export interface SceneAnchor {
  id: string;
  position: THREE.Vector3;
}

export interface ProjectedAnchor {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

function hasFinitePosition(position: THREE.Vector3): boolean {
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    Number.isFinite(position.z)
  );
}

function isWithinBounds(value: number, maximum: number): boolean {
  return value >= 0 && value <= maximum;
}

export function projectSceneAnchors(
  camera: THREE.Camera,
  anchors: readonly SceneAnchor[],
  width: number,
  height: number,
): ProjectedAnchor[] {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    throw new TypeError(
      "projectSceneAnchors requires positive finite width and height",
    );
  }

  return anchors.map((anchor) => {
    if (!hasFinitePosition(anchor.position)) {
      return { id: anchor.id, x: 0, y: 0, visible: false };
    }

    const ndc = anchor.position.clone().project(camera);
    const x = ((ndc.x + 1) * width) / 2;
    const y = ((1 - ndc.y) * height) / 2;
    const visible =
      Number.isFinite(ndc.x) &&
      Number.isFinite(ndc.y) &&
      Number.isFinite(ndc.z) &&
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      ndc.z >= -1 &&
      ndc.z <= 1 &&
      isWithinBounds(x, width) &&
      isWithinBounds(y, height);

    return { id: anchor.id, x, y, visible };
  });
}

export function areProjectedAnchorsEqual(
  previous: readonly ProjectedAnchor[],
  next: readonly ProjectedAnchor[],
): boolean {
  if (previous.length !== next.length) {
    return false;
  }

  for (let index = 0; index < previous.length; index += 1) {
    const before = previous[index];
    const after = next[index];
    if (
      !before ||
      !after ||
      before.id !== after.id ||
      before.x !== after.x ||
      before.y !== after.y ||
      before.visible !== after.visible
    ) {
      return false;
    }
  }

  return true;
}
