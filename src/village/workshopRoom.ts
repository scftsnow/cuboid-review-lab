import { Color, Scene, Vector3 } from "three";

import { createBlocks } from "./villageBlocks";

export const workshopSpawn = new Vector3(0, 0, 4.45);
export const benchSurface = new Vector3(0, 1.12, -2.48);

const roomFrontZ = 5.5;
const roomFrontLimit = 5.13;
const doorHalfWidth = 1.1;
const backWallTopY = 3.8;
const sideWallTopY = 3.48;
// Stay above the unchanged indoor camera maximum of 3.1 + 6.4 * 0.46 = 6.044.
const ceilingUndersideY = 6.4;
const ceilingThickness = 0.3;

export async function createWorkshopRoom() {
  const scene = new Scene();
  scene.background = new Color(0x565048);
  const blocks = await createBlocks(scene);
  blocks.box("planks", 0, -0.15, 0, 11, 0.3, 11);
  blocks.box("plaster", 0, 1.9, -5.5, 11.5, 3.8, 0.38);
  blocks.box("plaster", -5.5, 1.74, 0, 0.36, 3.48, roomFrontZ * 2);
  blocks.box("plaster", 5.5, 1.74, 0, 0.36, 3.48, roomFrontZ * 2);
  blocks.box(
    "plaster",
    0,
    (backWallTopY + ceilingUndersideY) / 2,
    -5.5,
    11.5,
    ceilingUndersideY - backWallTopY,
    0.38,
  );
  for (const x of [-5.5, 5.5]) {
    blocks.box(
      "plaster",
      x,
      (sideWallTopY + ceilingUndersideY) / 2,
      0,
      0.36,
      ceilingUndersideY - sideWallTopY,
      roomFrontZ * 2,
    );
  }
  blocks.box("log", 0, 3.75, -5.29, 11.4, 0.28, 0.33);
  blocks.box("path", 0, 0.013, 1.74, 2.45, 0.027, 6.78);

  const frontPanelWidth = (11.5 - doorHalfWidth * 2) / 2;
  for (const side of [-1, 1]) {
    blocks.box(
      "plaster",
      side * (doorHalfWidth + frontPanelWidth / 2),
      1.9,
      roomFrontZ,
      frontPanelWidth,
      3.8,
      0.38,
    );
    blocks.box(
      "plaster",
      side * (doorHalfWidth + frontPanelWidth / 2),
      (backWallTopY + ceilingUndersideY) / 2,
      roomFrontZ,
      frontPanelWidth,
      ceilingUndersideY - backWallTopY,
      0.38,
    );
  }
  blocks.box(
    "plaster",
    0,
    (backWallTopY + ceilingUndersideY) / 2,
    roomFrontZ,
    doorHalfWidth * 2,
    ceilingUndersideY - backWallTopY,
    0.38,
  );
  blocks.box("log", 0, 3.9, roomFrontZ - 0.26, 11.4, 0.28, 0.33);
  for (const x of [-5.1, -doorHalfWidth - 0.25, doorHalfWidth + 0.25, 5.1]) {
    blocks.box("log", x, 1.83, roomFrontZ - 0.26, 0.35, 3.64, 0.33);
  }
  for (const z of [roomFrontZ - 0.23, roomFrontZ + 0.23]) {
    for (const x of [-doorHalfWidth, doorHalfWidth]) {
      blocks.box("door", x, 1.8, z, 0.18, 3.6, 0.1);
    }
    blocks.box("door", 0, 3.86, z, doorHalfWidth * 2 + 0.6, 0.12, 0.1);
  }
  blocks.box(
    "door",
    0,
    1.79,
    roomFrontZ - 0.04,
    doorHalfWidth * 2 - 0.12,
    3.5,
    0.16,
  );
  for (const y of [0.38, 1.79, 3.2]) {
    blocks.box(
      "log",
      0,
      y,
      roomFrontZ - 0.15,
      doorHalfWidth * 2 - 0.3,
      0.14,
      0.06,
    );
  }
  for (const x of [-0.72, -0.24, 0.24, 0.72]) {
    blocks.box("planks", x, 1.79, roomFrontZ - 0.15, 0.08, 3.12, 0.06);
  }
  blocks.box("log", 0.68, 1.78, roomFrontZ - 0.3, 0.2, 0.2, 0.1);
  blocks.box("cream", 0.68, 1.78, roomFrontZ - 0.38, 0.1, 0.1, 0.12);
  blocks.box(
    "log",
    doorHalfWidth + 0.58,
    3.42,
    roomFrontZ - 0.24,
    0.28,
    0.1,
    0.18,
  );
  blocks.box(
    "light",
    doorHalfWidth + 0.58,
    3.16,
    roomFrontZ - 0.24,
    0.28,
    0.4,
    0.2,
  );
  blocks.box("cream", 0, 0.035, roomFrontZ - 0.4, doorHalfWidth * 2, 0.05, 0.2);

  for (const x of [-5.1, -1.88, 1.88, 5.1]) {
    blocks.box("log", x, 1.83, -5.24, 0.35, 3.64, 0.33);
  }
  for (const x of [-3.48, 0, 3.48]) {
    blocks.box("log", x, 2.54, -5.24, 1.75, 1.4, 0.3);
    blocks.box("window", x, 2.54, -5.04, 1.49, 1.13, 0.1);
    blocks.box("cream", x, 2.54, -4.97, 0.09, 1.11, 0.07);
    blocks.box("cream", x, 2.54, -4.97, 1.49, 0.09, 0.07);
  }

  blocks.box("planks", benchSurface.x, 1.01, benchSurface.z, 4.3, 0.22, 1.68);
  blocks.box("door", 0, 0.78, benchSurface.z, 3.94, 0.23, 1.35);
  for (const x of [-1.8, 1.8]) {
    for (const z of [benchSurface.z - 0.58, benchSurface.z + 0.58]) {
      blocks.box("log", x, 0.46, z, 0.29, 0.92, 0.29);
    }
    blocks.box("cream", x, 1.13, benchSurface.z, 0.34, 0.04, 0.6);
  }

  for (const x of [-4.16, 4.16]) {
    blocks.box("planks", x, 0.45, -3.93, 1.7, 0.9, 1.1);
    blocks.box("door", x, 0.9, -3.93, 1.76, 0.2, 1.13);
    blocks.box("light", x, 2.3, -5.02, 0.32, 0.44, 0.3);
    blocks.box("log", x, 2.58, -5.1, 0.55, 0.14, 0.32);
    blocks.box("stone", x, 1.18, -3.91, 0.52, 0.32, 0.48);
    blocks.box("banner", x + 0.54, 1.14, -3.91, 0.35, 0.25, 0.37);
  }
  blocks.box(
    "planks",
    0,
    ceilingUndersideY + ceilingThickness / 2,
    0,
    11.5,
    ceilingThickness,
    11.5,
  );
  blocks.finish();
  return { scene, dispose: blocks.dispose };
}

export function canWalkInRoom(x: number, z: number) {
  return (
    Math.abs(x) < 4.94 &&
    z > -3.3 &&
    z < roomFrontLimit &&
    (Math.abs(x) > 2.46 || Math.abs(z - benchSurface.z) > 1.12)
  );
}

export function nearBench(x: number, z: number) {
  return Math.abs(x) < 2.2 && z > benchSurface.z && z < benchSurface.z + 2.75;
}

export function nearRoomExit(x: number, z: number) {
  return Math.abs(x) < doorHalfWidth && z > 4.05 && z < roomFrontLimit;
}
