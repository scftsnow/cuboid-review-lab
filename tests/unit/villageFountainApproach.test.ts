import { expect, it } from "vitest";
import { readVillageApproach } from "../../src/village/villageApproach";
import { FOUNTAIN_CENTER } from "../../src/village/villageBuildings";

it("offers the fountain action from the walkway beside the rim", () => {
  const { x, z } = FOUNTAIN_CENTER;
  const approach = (dx: number, dz: number) =>
    readVillageApproach({ phase: "walk", x: x + dx, z: z + dz });

  expect(approach(-2.55, 0)).toEqual({ kind: "fountain" });
  expect(approach(-2.25, 2.15)).toEqual({ kind: "fountain" });
  expect(approach(0, 0)).toBeNull();
  expect(approach(-3.2, 0)).toBeNull();
});
