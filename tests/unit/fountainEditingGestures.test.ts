import { expect, test } from "vitest";
import type { FountainBox } from "../../src/village/fountainDraftStorage";
import { boxAfterResize } from "../../src/village/fountainEditActions";
import { createFountainPinch } from "../../src/village/fountainPinch";

test("the opposite lower corner stays put while dragging an upper corner on a rotated box", () => {
  const box: FountainBox = {
    placementId: "a",
    partId: "part",
    origin: { x: 4, y: 0, z: 4 },
    rotation: 1,
    size: { width: 2, height: 3, depth: 6 },
  };
  const control = { x: -1, z: -1, pixels: { x: 0, y: -20 } } as const;
  expect(boxAfterResize(box, control, 4, -20)).toMatchObject({
    size: { width: 3, height: 4, depth: 6 },
    origin: { x: 4, y: 0, z: 3 },
  });
  expect(boxAfterResize(box, control, 30, 0)).toBe(box);
});

test("pinching locks editing until both contacts are lifted", () => {
  const pinch = createFountainPinch();
  const first = { x: 100, y: 100 };
  expect(pinch.start(1, first)).toBe(false);
  expect(pinch.start(2, { x: 180, y: 100 })).toBe(true);
  expect(pinch.update(2, "move", { x: 220, y: 100 })).toBe(1.5);
  expect(pinch.update(2, "end", { x: 220, y: 100 })).toBe(1);
  expect(pinch.update(1, "move", { x: 125, y: 100 })).toBe(1);
  expect(pinch.update(1, "end", { x: 125, y: 100 })).toBe(1);
  expect(pinch.start(1, first)).toBe(false);
  expect(pinch.update(1, "move", { x: 120, y: 100 })).toBeUndefined();
});
