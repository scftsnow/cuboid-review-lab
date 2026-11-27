import { expect, it } from "vitest";
import { readVillageApproach } from "../../src/village/villageApproach";
import {
  FOUNTAIN_CENTER,
  FOUNTAIN_COLLISION_HALF,
  isWalkable,
} from "../../src/village/villageBuildings";
import { entrance } from "../../src/village/villageTerrain";

it("offers the fountain action from the walkway beside the rim", () => {
  const { x, z } = FOUNTAIN_CENTER;
  const approach = (dx: number, dz: number) =>
    readVillageApproach({ phase: "walk", x: x + dx, z: z + dz });

  expect(x).toBe(entrance.x);
  expect(z).toBeLessThan(entrance.z);
  expect(approach(0, FOUNTAIN_COLLISION_HALF + 0.6)).toEqual({
    kind: "fountain",
  });
  expect(approach(-FOUNTAIN_COLLISION_HALF - 0.6, 0)).toEqual({
    kind: "fountain",
  });
  expect(approach(0, 0)).toBeNull();
  for (const side of [-1, 1]) {
    const bypassX = side * (FOUNTAIN_COLLISION_HALF + 2);
    expect(isWalkable(x + bypassX, z)).toBe(true);
    expect(approach(bypassX, 0)).toBeNull();
  }
});
