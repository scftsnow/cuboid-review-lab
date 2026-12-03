import { expect, test } from "vitest";
import type { FountainBox } from "../../src/village/fountainDraftStorage";
import {
  boxAfterResize,
  removeFountainBox,
} from "../../src/village/fountainEditActions";
import { createFountainPinch } from "../../src/village/fountainPinch";

test("the opposite lower corner stays put while dragging an upper corner on a rotated box", () => {
  const box: FountainBox = {
    placementId: "a",
    partId: "part",
    origin: { x: 4, y: 0, z: 4 },
    rotation: 1,
    size: { width: 2, height: 3, depth: 6 },
  };
  const control = { x: -1, y: 1, z: -1, pixels: { x: 0, y: -20 } } as const;
  expect(boxAfterResize(box, control, 4, -20)).toMatchObject({
    size: { width: 3, height: 4, depth: 6 },
    origin: { x: 4, y: 0, z: 3 },
  });
  expect(boxAfterResize(box, control, 30, 0)).toBe(box);
});

test("a lower corner can enlarge a grounded box and holds the upper corner above ground when possible", () => {
  const box: FountainBox = {
    placementId: "a",
    partId: "part",
    origin: { x: 4, y: 0, z: 4 },
    rotation: 0,
    size: { width: 2, height: 2, depth: 2 },
  };
  const control = { x: 1, y: -1, z: 1, pixels: { x: 0, y: 22 } } as const;
  expect(boxAfterResize(box, control, 0, 22)).toMatchObject({
    size: { width: 3, height: 3, depth: 3 },
    origin: { x: 4, y: 0, z: 4 },
  });
  const raised = { ...box, origin: { ...box.origin, y: 3 } };
  expect(boxAfterResize(raised, control, 0, 22)).toMatchObject({
    size: { width: 3, height: 3, depth: 3 },
    origin: { x: 4, y: 2, z: 4 },
  });
});

test("deleting a support settles the remaining stack and leaves other boxes in place", () => {
  const base: FountainBox = {
    placementId: "base",
    partId: "part",
    origin: { x: 4, y: 0, z: 4 },
    rotation: 0,
    size: { width: 2, height: 2, depth: 2 },
  };
  const above = {
    ...base,
    placementId: "above",
    origin: { ...base.origin, y: 2 },
  };
  const separate = {
    ...base,
    placementId: "separate",
    origin: { ...base.origin, x: 10 },
  };
  expect(removeFountainBox([above, base, separate], "base")).toEqual([
    { ...above, origin: base.origin },
    separate,
  ]);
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
