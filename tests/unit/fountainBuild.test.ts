import { expect, test } from "vitest";
import type { PlacedPart } from "../../src/geometry/assemblyPlacement";
import { validateFountainBuild } from "../../src/geometry/fountainBuild";

const box = (
  placementId: string,
  x: number,
  y: number,
  z: number,
): PlacedPart => ({
  placementId,
  partId: "reward",
  size: { width: 2, height: 1, depth: 2 },
  origin: { x, y, z },
  rotation: 0,
});

test("supports an expanded floor and real stacks in any storage order", () => {
  const base = box("base", 12, 0, 12);
  const top = box("top", 12, 1, 12);
  const side = box("side", 10, 0, 12);
  expect(validateFountainBuild([top, side, base])).toBeNull();
  expect(validateFountainBuild([top])).toBe("NO_CONTACT");
});

test("rejects overlapping or below-floor boxes", () => {
  expect(
    validateFountainBuild([box("base", 4, 0, 4), box("overlap", 5, 0, 4)]),
  ).toBe("OVERLAP");
  expect(validateFountainBuild([box("below", 4, -1, 4)])).toBe("OUT_OF_BOUNDS");
});
