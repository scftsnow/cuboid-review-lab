import type { TopicId } from "../lesson/topics";
import type { BlockMaterial, Blocks } from "./villageBlocks";

export const FOUNTAIN_CENTER: Readonly<{ x: number; z: number }> =
  Object.freeze({ x: 0, z: 2.5 });
const FOUNTAIN_WIDTH = 5.1;
export const FOUNTAIN_COLLISION_HALF = FOUNTAIN_WIDTH / 2 + 0.25;
const FOUNTAIN_INTERACTION_REACH = 1.2;
export const FOUNTAIN_SIGN = Object.freeze({
  width: 5.15,
  height: 1.2,
  y: 4.25,
  zOffset: -1.65,
});

type House = {
  x: number;
  z: number;
  width: number;
  depth: number;
  roof: BlockMaterial;
  topicId: TopicId;
};

const firstWorkshop: House = {
  x: 0,
  z: -16,
  width: 6.2,
  depth: 4.6,
  roof: "roof",
  topicId: "SOLID",
};
const houses: House[] = [
  { x: -13, z: 7, width: 5.4, depth: 4.5, roof: "roof", topicId: "FACES" },
  { x: 13, z: 7, width: 5.8, depth: 4.8, roof: "blueRoof", topicId: "NET-C" },
  {
    x: -13,
    z: -10,
    width: 5.5,
    depth: 4.6,
    roof: "yellowRoof",
    topicId: "SKETCH",
  },
  { x: 13, z: -10, width: 6, depth: 5, roof: "greenRoof", topicId: "NET-R" },
  firstWorkshop,
];

export type WorkshopDoor = {
  topicId: TopicId;
  x: number;
  z: number;
};

export function workshopDoors(): WorkshopDoor[] {
  return houses.map(({ x, z, depth, topicId }) => ({
    x,
    z: z + depth / 2,
    topicId,
  }));
}

export function nearWorkshopDoor(x: number, z: number): WorkshopDoor | null {
  let nearest: WorkshopDoor | null = null;
  let nearestDistance = Infinity;
  for (const door of workshopDoors()) {
    if (Math.abs(x - door.x) >= 2.15 || z <= door.z || z >= door.z + 3.75)
      continue;
    const distance = (x - door.x) ** 2 + (z - door.z) ** 2;
    if (distance < nearestDistance) {
      nearest = door;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function isWalkable(x: number, z: number) {
  if (z < -20.7 || z > 22 || (z > 21.3 && Math.abs(x) > 1.35)) return false;
  if ((Math.abs(x) / 24.4) ** 3.2 + (Math.abs(z) / 22.2) ** 3.2 > 1)
    return false;
  if (
    Math.abs(x - FOUNTAIN_CENTER.x) < FOUNTAIN_COLLISION_HALF &&
    Math.abs(z - FOUNTAIN_CENTER.z) < FOUNTAIN_COLLISION_HALF
  ) {
    return false;
  }
  return houses.every(
    (house) =>
      Math.abs(x - house.x) > house.width / 2 + 0.34 ||
      Math.abs(z - house.z) > house.depth / 2 + 0.53,
  );
}

export function nearFountain(x: number, z: number) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (!isWalkable(x, z)) return false;
  const dx = Math.max(
    0,
    Math.abs(x - FOUNTAIN_CENTER.x) - FOUNTAIN_COLLISION_HALF,
  );
  const dz = Math.max(
    0,
    Math.abs(z - FOUNTAIN_CENTER.z) - FOUNTAIN_COLLISION_HALF,
  );
  return dx * dx + dz * dz <= FOUNTAIN_INTERACTION_REACH ** 2;
}

export function drawBuildings(blocks: Blocks) {
  for (const house of houses) drawHouse(blocks, house);

  for (const x of [-2.35, 2.35]) {
    blocks.box("stone", x, 0.29, 17.35, 0.82, 0.58, 0.84);
    blocks.box("log", x, 1.65, 17.35, 0.55, 2.38, 0.58);
    blocks.box("roof", x, 3.04, 17.35, 0.86, 0.33, 0.94);
    blocks.box("light", x, 2.42, 17.7, 0.32, 0.39, 0.18);
  }
  drawFountain(blocks);
}

function drawFountain(blocks: Blocks) {
  const { x, z } = FOUNTAIN_CENTER;
  const rimWidth = 0.38;
  const insideWidth = FOUNTAIN_WIDTH - 2 * rimWidth;
  const rimOffset = (FOUNTAIN_WIDTH - rimWidth) / 2;
  blocks.box("stone", x, 0.21, z, FOUNTAIN_WIDTH, 0.42, FOUNTAIN_WIDTH);
  blocks.box("wellWater", x, 0.49, z, insideWidth, 0.14, insideWidth);
  for (const side of [-1, 1]) {
    blocks.box(
      "stone",
      x + side * rimOffset,
      0.54,
      z,
      rimWidth,
      0.6,
      FOUNTAIN_WIDTH,
    );
    blocks.box(
      "stone",
      x,
      0.54,
      z + side * rimOffset,
      insideWidth,
      0.6,
      rimWidth,
    );
    blocks.box(
      "log",
      x + side * 2.06,
      2.26,
      z + FOUNTAIN_SIGN.zOffset - 0.14,
      0.26,
      3.72,
      0.26,
    );
  }
  blocks.box("stone", x, 0.93, z, 0.82, 1, 0.82);
  blocks.box("stone", x, 1.49, z, 2.3, 0.22, 2.3);
  blocks.box("wellWater", x, 1.64, z, 2.04, 0.14, 2.04);
  blocks.box("wellWater", x, 2.09, z, 0.48, 0.92, 0.48);
  blocks.box("wellWater", x, 2.53, z, 0.78, 0.17, 0.78);
}

function drawHouse(blocks: Blocks, { x, z, width, depth, roof }: House) {
  const front = z + depth / 2;
  blocks.box("stone", x, 0.24, z, width + 0.12, 0.48, depth + 0.12);
  blocks.box("plaster", x, 1.64, z, width, 2.35, depth);
  for (const edgeX of [x - width / 2 + 0.11, x + width / 2 - 0.11]) {
    for (const edgeZ of [z - depth / 2 + 0.11, front - 0.11]) {
      blocks.box("log", edgeX, 1.63, edgeZ, 0.3, 2.53, 0.3);
    }
  }
  blocks.box("log", x, 2.69, front + 0.04, width, 0.18, 0.15);
  blocks.box("log", x, 1.38, front + 0.07, 1.3, 2.2, 0.31);
  blocks.box("door", x, 1.26, front + 0.25, 0.94, 1.77, 0.13);
  blocks.box("light", x + 0.26, 1.08, front + 0.33, 0.11, 0.12, 0.08);
  blocks.box("stone", x, 0.13, front + 0.52, 1.46, 0.26, 0.8);
  blocks.box("banner", x, 2.63, front + 0.18, 1.22, 0.19, 0.12);

  for (const windowX of [x - width * 0.3, x + width * 0.3]) {
    blocks.box("log", windowX, 1.76, front + 0.04, 1.06, 0.96, 0.19);
    blocks.box("window", windowX, 1.76, front + 0.15, 0.81, 0.71, 0.08);
    blocks.box("cream", windowX, 1.76, front + 0.2, 0.79, 0.075, 0.065);
    blocks.box("cream", windowX, 1.76, front + 0.2, 0.075, 0.71, 0.065);
    blocks.box("planks", windowX, 1.25, front + 0.2, 1.12, 0.16, 0.36);
  }

  for (let tier = 0; tier < 5; tier++) {
    blocks.box(
      roof,
      x,
      2.98 + tier * 0.39,
      z,
      width + 0.8 - tier * 1.08,
      0.4,
      depth + 0.76,
    );
  }
  blocks.box(
    "stone",
    x + width * 0.29,
    3.82,
    z - depth * 0.23,
    0.65,
    1.42,
    0.65,
  );
  blocks.box(
    "roof",
    x + width * 0.29,
    4.56,
    z - depth * 0.23,
    0.86,
    0.21,
    0.85,
  );
}
