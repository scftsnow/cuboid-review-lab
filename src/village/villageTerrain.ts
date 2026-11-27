import type { Blocks } from "./villageBlocks";

export const entrance = { x: 0, z: 20 };

export function drawTerrain(blocks: Blocks) {
  for (let z = -23; z <= 24; z++) {
    for (let x = -26; x <= 26; x++) {
      const edge = islandEdge(x, z);
      if (edge > 1.03) continue;
      if (edge > 0.88) {
        blocks.box("sand", x, -0.76, z, 1, 1.05, 1);
        continue;
      }
      const center = Math.abs(x) < 7 && z > -4 && z < 10;
      const mainRoad = Math.abs(x) <= 1;
      const crossRoad =
        Math.abs(x) < 17 && (Math.abs(z + 5) <= 1 || Math.abs(z - 11) <= 1);
      const road = mainRoad || crossRoad;
      const approach = Math.abs(x) <= 2 && z >= 19;
      const path = center || road || approach;
      blocks.box(path ? "path" : "grass", x, -0.11, z, 1, 0.22, 1);
      if (
        islandEdge(x + 1, z) > 0.88 ||
        islandEdge(x - 1, z) > 0.88 ||
        islandEdge(x, z + 1) > 0.88 ||
        islandEdge(x, z - 1) > 0.88
      ) {
        blocks.box("earth", x, -0.68, z, 1, 0.96, 1);
      }
    }
  }

  blocks.box("water", 0, -1.44, 0, 300, 0.05, 300);
  for (let i = 0; i < 110; i++) {
    const x = Math.sin(i * 8.17) * (18 + (i % 15) * 1.58);
    const z = Math.cos(i * 4.32) * (18 + (i % 11) * 2.41);
    if (islandEdge(x, z) < 1.16) continue;
    blocks.box(
      i % 3 ? "ripple" : "foam",
      x,
      -1.406,
      z,
      0.45 + (i % 5) * 0.32,
      0.015,
      0.09,
    );
  }

  for (let z = 21; z < 28; z += 0.62) {
    blocks.box("planks", 0, -0.1, z, 3.15, 0.2, 0.61);
  }
  for (const x of [-1.48, 1.48]) {
    for (const z of [22, 24.75, 27.55]) {
      blocks.box("log", x, -0.36, z, 0.25, 2.2, 0.25);
    }
  }
}

function islandEdge(x: number, z: number) {
  return (Math.abs(x) / 27) ** 3.2 + (Math.abs(z) / 24) ** 3.2;
}
