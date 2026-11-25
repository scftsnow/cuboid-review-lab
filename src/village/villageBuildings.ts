import type { BlockMaterial, Blocks } from "./villageBlocks";

type House = {
  x: number;
  z: number;
  width: number;
  depth: number;
  roof: BlockMaterial;
};

const firstWorkshop: House = {
  x: 0,
  z: -10.1,
  width: 6.2,
  depth: 4.6,
  roof: "roof",
};
const houses: House[] = [
  { x: -7.7, z: 4.1, width: 5.4, depth: 4.5, roof: "roof" },
  { x: 7.7, z: 5.1, width: 5.8, depth: 4.8, roof: "blueRoof" },
  { x: -8.1, z: -6.8, width: 5.5, depth: 4.6, roof: "yellowRoof" },
  { x: 7.5, z: -6.1, width: 6, depth: 5, roof: "greenRoof" },
  firstWorkshop,
];

export function nearWorkshopDoor(x: number, z: number) {
  const doorZ = firstWorkshop.z + firstWorkshop.depth / 2;
  return Math.abs(x - firstWorkshop.x) < 1.42 && z > doorZ && z < doorZ + 2.85;
}

export function isWalkable(x: number, z: number) {
  if (z < -12.9 || z > 15.6 || (z > 14.6 && Math.abs(x) > 1.16)) return false;
  if ((Math.abs(x) / 17.6) ** 3 + (Math.abs(z) / 16.3) ** 3 > 1) return false;
  if (Math.abs(x - 3.2) < 1.55 && Math.abs(z - 0.3) < 1.5) return false;
  return houses.every(
    (house) =>
      Math.abs(x - house.x) > house.width / 2 + 0.34 ||
      Math.abs(z - house.z) > house.depth / 2 + 0.53,
  );
}

export function drawBuildings(blocks: Blocks) {
  for (const house of houses) drawHouse(blocks, house);

  for (const x of [-2.35, 2.35]) {
    blocks.box("stone", x, 0.29, 11.35, 0.82, 0.58, 0.84);
    blocks.box("log", x, 1.65, 11.35, 0.55, 2.38, 0.58);
    blocks.box("roof", x, 3.04, 11.35, 0.86, 0.33, 0.94);
    blocks.box("light", x, 2.42, 11.7, 0.32, 0.39, 0.18);
  }
  blocks.box("log", 0, 2.98, 11.35, 4.85, 0.33, 0.44);
  blocks.box("planks", 0, 3.37, 11.36, 1.74, 0.78, 0.24);
  for (const x of [-0.34, 0, 0.34]) {
    blocks.box("cream", x, x === 0 ? 3.43 : 3.33, 11.5, 0.23, 0.24, 0.06);
  }

  const wellX = 3.2;
  const wellZ = 0.3;
  blocks.box("stone", wellX, 0.18, wellZ, 2.6, 0.36, 2.6);
  blocks.box("wellWater", wellX, 0.37, wellZ, 1.97, 0.08, 1.97);
  for (const sign of [-1, 1]) {
    blocks.box("stone", wellX + sign * 1.04, 0.43, wellZ, 0.26, 0.42, 2.3);
    blocks.box("stone", wellX, 0.43, wellZ + sign * 1.04, 2.08, 0.42, 0.26);
  }
  blocks.box("stone", wellX, 0.75, wellZ, 0.42, 0.78, 0.42);
  blocks.box("wellWater", wellX, 1.18, wellZ, 0.66, 0.14, 0.66);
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
