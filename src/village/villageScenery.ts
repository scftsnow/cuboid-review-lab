import type { Blocks } from "./villageBlocks";

const trees = [
  [-22, 7],
  [-18, 14],
  [-22, -1],
  [-22, -9],
  [-19, -15],
  [-10, -18],
  [-5, -20],
  [5, -20],
  [18, -16],
  [22, -8],
  [22, 0],
  [22, 8],
  [18, 14],
  [6, 16],
  [-7, 15],
  [-18, -4],
  [-6, 2],
  [6, -7],
  [-6, -9],
  [8, 4],
];

export function drawScenery(blocks: Blocks) {
  trees.forEach(([x, z], index) => {
    const variation = 0.8 + (index % 4) * 0.12;
    const leaf = index % 5 === 1 || index % 5 === 4 ? "goldenLeaves" : "leaves";
    blocks.box("log", x, 1.21 * variation, z, 0.46, 2.42 * variation, 0.47);
    blocks.box(
      leaf,
      x,
      2.42 * variation,
      z,
      2.05 * variation,
      1.24 * variation,
      1.95 * variation,
    );
    blocks.box(
      leaf,
      x + 0.12,
      3.24 * variation,
      z - 0.1,
      1.36 * variation,
      0.86 * variation,
      1.29 * variation,
    );
    blocks.box(
      leaf,
      x - 0.2,
      3.75 * variation,
      z - 0.02,
      0.72 * variation,
      0.54 * variation,
      0.75 * variation,
    );
  });

  for (let i = 0; i < 65; i++) {
    const x = Math.sin((i + 1) * 11.3) * 20.6;
    const z = Math.cos((i + 1) * 6.2) * 17.6;
    if (
      Math.abs(x) < 3 ||
      Math.abs(z + 1) < 2 ||
      (Math.abs(x) / 23) ** 3 + (Math.abs(z) / 21) ** 3 > 0.8
    )
      continue;
    if (i % 4 === 0) {
      blocks.box("rock", x, 0.13, z, 0.48, 0.26, 0.36);
    } else {
      const flower = i % 2 === 0 ? "flower" : "flowerRed";
      blocks.box("leaves", x, 0.13, z, 0.07, 0.26, 0.07);
      blocks.box(flower, x, 0.27, z, 0.22, 0.15, 0.19);
    }
  }

  for (const [x, z] of [
    [-2.6, 8],
    [2.6, 8],
    [-5.5, -5],
    [5.5, -5],
    [-2.4, -11],
    [2.4, -11],
  ]) {
    blocks.box("stone", x, 0.12, z, 0.45, 0.24, 0.45);
    blocks.box("log", x, 0.83, z, 0.17, 1.45, 0.18);
    blocks.box("light", x, 1.67, z, 0.32, 0.36, 0.33);
    blocks.box("door", x, 1.89, z, 0.42, 0.13, 0.43);
  }

  for (const [x, y, z] of [
    [-32, 14, -38],
    [4, 17, -44],
    [30, 14, -31],
    [-39, 10, 4],
  ]) {
    blocks.box("cloud", x, y, z, 8.1, 0.82, 2.6);
    blocks.box("cloud", x - 0.9, y + 0.62, z - 0.34, 4.4, 0.68, 2.3);
    blocks.box("cloud", x + 3.6, y - 0.16, z + 0.64, 3.1, 0.48, 1.43);
  }
}
