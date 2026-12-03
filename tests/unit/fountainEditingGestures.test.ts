import { expect, test } from "vitest";
import type { FountainBox } from "../../src/village/fountainDraftStorage";
import {
  boxAfterResize,
  chooseFountainResizeAxis,
  copyFountainBox,
  removeFountainBox,
} from "../../src/village/fountainEditActions";
import { createFountainPinch } from "../../src/village/fountainPinch";

const axes = {
  x: { x: 20, y: 11 },
  y: { x: 0, y: -20 },
  z: { x: -23, y: 9 },
};
const box: FountainBox = {
  placementId: "a",
  partId: "part",
  origin: { x: 4, y: 0, z: 4 },
  rotation: 0,
  size: { width: 2, height: 2, depth: 2 },
};

test("a corner drag chooses the closest axis in either direction", () => {
  expect(chooseFountainResizeAxis(axes, 20, 10)).toBe("x");
  expect(chooseFountainResizeAxis(axes, 0, 20)).toBe("y");
  expect(chooseFountainResizeAxis(axes, 23, -9)).toBe("z");
});

test("growing on each projected axis changes only its dimension", () => {
  const corner = { x: 1, y: 1, z: 1, axes } as const;
  expect(boxAfterResize(box, corner, "x", 20, 11).size).toEqual({
    width: 3,
    height: 2,
    depth: 2,
  });
  expect(boxAfterResize(box, corner, "y", 0, -20).size).toEqual({
    width: 2,
    height: 3,
    depth: 2,
  });
  expect(boxAfterResize(box, corner, "z", -23, 9).size).toEqual({
    width: 2,
    height: 2,
    depth: 3,
  });
  expect(boxAfterResize(box, corner, "y", 40, 0)).toBe(box);
});

test("resizing from the opposite side anchors the far face of a rotated box", () => {
  const control = { x: -1, y: 1, z: 1, axes } as const;
  expect(
    boxAfterResize({ ...box, rotation: 1 }, control, "x", 20, 11),
  ).toMatchObject({
    size: { width: 2, height: 2, depth: 3 },
    origin: { x: 3, y: 0, z: 4 },
  });
});

test("a lower corner changes only height and keeps a grounded box on the floor", () => {
  const control = {
    x: 1,
    y: -1,
    z: 1,
    axes: { ...axes, y: { x: 0, y: 22 } },
  } as const;
  expect(boxAfterResize(box, control, "y", 0, 22)).toMatchObject({
    size: { width: 2, height: 3, depth: 2 },
    origin: { x: 4, y: 0, z: 4 },
  });
  const raised = { ...box, origin: { ...box.origin, y: 3 } };
  expect(boxAfterResize(raised, control, "y", 0, 22)).toMatchObject({
    size: { width: 2, height: 3, depth: 2 },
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

test("copying keeps dimensions, color, and strokes on a new placement", () => {
  const original: FountainBox = {
    ...box,
    rotation: 1,
    faces: {
      top: {
        color: "#223344",
        strokes: [{ color: "#ffffff", points: [{ x: 0.5, y: 0.5 }] }],
      },
    },
  };
  const copy = copyFountainBox(original, [original]);
  expect(copy.failure).toBeNull();
  expect(copy.box.placementId).not.toBe(original.placementId);
  expect(copy.box).toMatchObject({
    partId: original.partId,
    rotation: original.rotation,
    size: original.size,
    faces: original.faces,
  });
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
