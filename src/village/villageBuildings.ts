import type { TopicId } from "../lesson/topics";
import type { BlockMaterial, Blocks } from "./villageBlocks";

export const FOUNTAIN_CENTER: Readonly<{ x: number; z: number }> =
  Object.freeze({ x: 3.2, z: 0.3 });
const FOUNTAIN_COLLISION_HALF_X = 1.55;
const FOUNTAIN_COLLISION_HALF_Z = 1.5;
const FOUNTAIN_INTERACTION_REACH = 1.2;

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
    Math.abs(x - FOUNTAIN_CENTER.x) < FOUNTAIN_COLLISION_HALF_X &&
    Math.abs(z - FOUNTAIN_CENTER.z) < FOUNTAIN_COLLISION_HALF_Z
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
    Math.abs(x - FOUNTAIN_CENTER.x) - FOUNTAIN_COLLISION_HALF_X,
  );
  const dz = Math.max(
    0,
    Math.abs(z - FOUNTAIN_CENTER.z) - FOUNTAIN_COLLISION_HALF_Z,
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
  blocks.box("log", 0, 2.98, 17.35, 4.85, 0.33, 0.44);
  blocks.box("planks", 0, 3.37, 17.36, 1.74, 0.78, 0.24);
  for (const x of [-0.34, 0, 0.34]) {
    blocks.box("cream", x, x === 0 ? 3.43 : 3.33, 17.5, 0.23, 0.24, 0.06);
  }

  const { x: fountainX, z: fountainZ } = FOUNTAIN_CENTER;
  blocks.box("stone", fountainX, 0.18, fountainZ, 2.6, 0.36, 2.6);
  blocks.box("wellWater", fountainX, 0.37, fountainZ, 1.97, 0.08, 1.97);
  for (const sign of [-1, 1]) {
    blocks.box(
      "stone",
      fountainX + sign * 1.04,
      0.43,
      fountainZ,
      0.26,
      0.42,
      2.3,
    );
    blocks.box(
      "stone",
      fountainX,
      0.43,
      fountainZ + sign * 1.04,
      2.08,
      0.42,
      0.26,
    );
  }
  blocks.box("stone", fountainX, 0.75, fountainZ, 0.42, 0.78, 0.42);
  blocks.box("wellWater", fountainX, 1.18, fountainZ, 0.66, 0.14, 0.66);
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
