import { describe, expect, it } from "vitest";
import {
  canPlacePlacement,
  placementCells,
  removeLastPlacement,
  rotatedSize,
  type GridBounds,
  type GridPoint,
  type PlaceResult,
  type PlacementInput,
  type PlacementSize,
  type PlacedPart,
  type QuarterTurn,
} from "../../src/geometry/assemblyPlacement";

const BOUNDS: GridBounds = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 8, y: 6, z: 8 },
};

function makePlacement(
  overrides: Partial<PlacementInput> = {},
): PlacementInput {
  return {
    placementId: "copy-1",
    partId: "boxcraft-fountain-part-1",
    size: { width: 2, height: 2, depth: 2 },
    origin: { x: 0, y: 0, z: 0 },
    rotation: 0,
    ...overrides,
  };
}

function oneCellPlacement(
  origin: GridPoint,
  placementId: string,
): PlacementInput {
  return makePlacement({
    placementId,
    size: { width: 1, height: 1, depth: 1 },
    origin,
  });
}

function tryPlace(
  origin: GridPoint,
  placementId: string,
  existing: readonly PlacedPart[] = [],
): PlaceResult {
  return canPlacePlacement(
    oneCellPlacement(origin, placementId),
    existing,
    BOUNDS,
  );
}

function expectPlaced(result: PlaceResult): Extract<PlaceResult, { ok: true }> {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("expected a successful placement");
  return result;
}

function expectFailure(
  result: PlaceResult,
  code: Extract<PlaceResult, { ok: false }>["code"],
): void {
  expect(result).toEqual({ ok: false, code });
}

describe("rotatedSize", () => {
  it("exchanges width and depth on odd quarter turns and keeps height", () => {
    const size: PlacementSize = { width: 4, height: 2, depth: 2 };

    expect(rotatedSize(size, 0)).toEqual(size);
    expect(rotatedSize(size, 1)).toEqual({ width: 2, height: 2, depth: 4 });
    expect(rotatedSize(size, 2)).toEqual(size);
    expect(rotatedSize(size, 3)).toEqual({ width: 2, height: 2, depth: 4 });
    expect(size).toEqual({ width: 4, height: 2, depth: 2 });
  });

  it("returns null for malformed size or rotation", () => {
    expect(rotatedSize({ width: 2.5, height: 2, depth: 2 }, 0)).toBeNull();
    expect(rotatedSize({ width: 0, height: 2, depth: 2 }, 0)).toBeNull();
    expect(rotatedSize({ width: 7, height: 2, depth: 2 }, 0)).toBeNull();
    expect(
      rotatedSize(
        { width: 4, height: 2, depth: 2 },
        4 as unknown as QuarterTurn,
      ),
    ).toBeNull();
  });
});

describe("placementCells", () => {
  it("lists every occupied integer cell in ascending x, y, z order", () => {
    expect(placementCells(makePlacement())).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 1 },
      { x: 1, y: 0, z: 0 },
      { x: 1, y: 0, z: 1 },
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 1, z: 1 },
    ]);
  });

  it("uses the rotated size and returns a fresh empty array for invalid input", () => {
    const rotated = makePlacement({
      size: { width: 4, height: 1, depth: 2 },
      rotation: 1,
    });
    expect(placementCells(rotated)).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 2 },
      { x: 0, y: 0, z: 3 },
      { x: 1, y: 0, z: 0 },
      { x: 1, y: 0, z: 1 },
      { x: 1, y: 0, z: 2 },
      { x: 1, y: 0, z: 3 },
    ]);

    const invalid = makePlacement({ size: { width: 0, height: 1, depth: 1 } });
    const first = placementCells(invalid);
    const second = placementCells(invalid);
    expect(first).toEqual([]);
    expect(second).toEqual([]);
    expect(second).not.toBe(first);
  });
});

describe("canPlacePlacement", () => {
  it("accepts a floor placement with an empty existing list and copies its input", () => {
    const input = makePlacement();
    const existing: readonly PlacedPart[] = [];
    const boundsSnapshot = JSON.parse(JSON.stringify(BOUNDS)) as GridBounds;
    const result = expectPlaced(canPlacePlacement(input, existing, BOUNDS));

    expect(result.placement).toEqual(input);
    expect(result.placement).not.toBe(input);
    expect(result.placement.size).not.toBe(input.size);
    expect(result.placement.origin).not.toBe(input.origin);
    expect(result.cells).toEqual(placementCells(input));
    expect(input).toEqual(makePlacement());
    expect(existing).toEqual([]);
    expect(BOUNDS).toEqual(boundsSnapshot);
  });

  it("rejects malformed input before considering bounds or occupancy", () => {
    const invalidInput = makePlacement({
      size: { width: 2.5, height: 1, depth: 1 },
      origin: { x: 9, y: 0, z: 0 },
    });
    expectFailure(canPlacePlacement(invalidInput, [], BOUNDS), "INVALID_INPUT");
    expectFailure(
      canPlacePlacement(makePlacement({ placementId: "" }), [], BOUNDS),
      "INVALID_INPUT",
    );
    expectFailure(
      canPlacePlacement(
        makePlacement(),
        [makePlacement({ partId: "" })],
        BOUNDS,
      ),
      "INVALID_INPUT",
    );
    expectFailure(
      canPlacePlacement(makePlacement(), [], {
        min: { x: 8, y: 0, z: 0 },
        max: { x: 0, y: 6, z: 8 },
      }),
      "INVALID_INPUT",
    );
  });

  it("distinguishes inclusive boundary success from OUT_OF_BOUNDS", () => {
    expectPlaced(tryPlace({ x: 8, y: 0, z: 8 }, "edge"));
    expectFailure(tryPlace({ x: 9, y: 0, z: 0 }, "outside"), "OUT_OF_BOUNDS");
    expectFailure(tryPlace({ x: 0, y: 7, z: 0 }, "above"), "OUT_OF_BOUNDS");
  });

  it("reports OVERLAP before evaluating contact", () => {
    const first = makePlacement();
    const duplicate = makePlacement({ placementId: "copy-2" });
    expectFailure(canPlacePlacement(duplicate, [first], BOUNDS), "OVERLAP");
  });

  it("accepts floor contact and face contact but rejects edge or corner contact", () => {
    const first = expectPlaced(canPlacePlacement(makePlacement(), [], BOUNDS));

    expectPlaced(tryPlace({ x: 5, y: 0, z: 5 }, "floor", [first.placement]));
    expectPlaced(tryPlace({ x: 2, y: 1, z: 0 }, "side", [first.placement]));
    expectPlaced(tryPlace({ x: 0, y: 2, z: 0 }, "top", [first.placement]));
    expectFailure(
      tryPlace({ x: 2, y: 2, z: 1 }, "edge", [first.placement]),
      "NO_CONTACT",
    );
    expectFailure(
      tryPlace({ x: 2, y: 2, z: 2 }, "corner", [first.placement]),
      "NO_CONTACT",
    );
  });
});

describe("removeLastPlacement", () => {
  it("removes only the final repeated copy without mutating the input", () => {
    const first = expectPlaced(canPlacePlacement(makePlacement(), [], BOUNDS));
    const secondInput = makePlacement({
      placementId: "copy-2",
      origin: { x: 2, y: 0, z: 0 },
    });
    const second = expectPlaced(
      canPlacePlacement(secondInput, [first.placement], BOUNDS),
    );
    const placements: readonly PlacedPart[] = [
      first.placement,
      second.placement,
    ];
    const snapshot = JSON.parse(JSON.stringify(placements)) as PlacedPart[];
    const undone = removeLastPlacement(placements);

    expect(first.placement.partId).toBe(second.placement.partId);
    expect(first.placement.placementId).toBe("copy-1");
    expect(second.placement.placementId).toBe("copy-2");
    expect(undone).toEqual([first.placement]);
    expect(undone).not.toBe(placements);
    expect(placements).toEqual(snapshot);
    expect(JSON.parse(JSON.stringify(placements))).toEqual(placements);

    const empty: readonly PlacedPart[] = [];
    expect(removeLastPlacement(empty)).toEqual([]);
    expect(removeLastPlacement(empty)).not.toBe(empty);
  });
});
