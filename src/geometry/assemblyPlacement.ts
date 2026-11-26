export type QuarterTurn = 0 | 1 | 2 | 3;

export interface GridPoint {
  x: number;
  y: number;
  z: number;
}

export interface GridBounds {
  min: GridPoint;
  max: GridPoint;
}

export interface PlacementSize {
  width: number;
  height: number;
  depth: number;
}

export interface PlacementInput {
  placementId: string;
  partId: string;
  size: PlacementSize;
  origin: GridPoint;
  rotation: QuarterTurn;
}

export type PlacedPart = PlacementInput;

export type PlacementFailureCode =
  "INVALID_INPUT" | "OUT_OF_BOUNDS" | "OVERLAP" | "NO_CONTACT";

export type PlaceResult =
  | { ok: true; placement: PlacedPart; cells: readonly GridPoint[] }
  | { ok: false; code: PlacementFailureCode };

const FACE_NEIGHBORS: readonly GridPoint[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isValidPoint(value: unknown): value is GridPoint {
  return (
    isRecord(value) &&
    isInteger(value.x) &&
    isInteger(value.y) &&
    isInteger(value.z)
  );
}

function isValidSize(value: unknown): value is PlacementSize {
  return (
    isRecord(value) &&
    isInteger(value.width) &&
    value.width >= 1 &&
    value.width <= 6 &&
    isInteger(value.height) &&
    value.height >= 1 &&
    value.height <= 6 &&
    isInteger(value.depth) &&
    value.depth >= 1 &&
    value.depth <= 6
  );
}

function isValidRotation(value: unknown): value is QuarterTurn {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

function isValidPlacement(value: unknown): value is PlacementInput {
  return (
    isRecord(value) &&
    typeof value.placementId === "string" &&
    value.placementId.length > 0 &&
    typeof value.partId === "string" &&
    value.partId.length > 0 &&
    isValidSize(value.size) &&
    isValidPoint(value.origin) &&
    isValidRotation(value.rotation)
  );
}

function isValidBounds(value: unknown): value is GridBounds {
  if (
    !isRecord(value) ||
    !isValidPoint(value.min) ||
    !isValidPoint(value.max)
  ) {
    return false;
  }
  return (
    value.min.x <= value.max.x &&
    value.min.y <= value.max.y &&
    value.min.z <= value.max.z
  );
}

function copyPoint(point: GridPoint): GridPoint {
  return { x: point.x, y: point.y, z: point.z };
}

function copySize(size: PlacementSize): PlacementSize {
  return { width: size.width, height: size.height, depth: size.depth };
}

function copyPlacement(placement: PlacedPart): PlacedPart {
  return {
    placementId: placement.placementId,
    partId: placement.partId,
    size: copySize(placement.size),
    origin: copyPoint(placement.origin),
    rotation: placement.rotation,
  };
}

function cellKey(cell: GridPoint): string {
  return cell.x + "," + cell.y + "," + cell.z;
}

function isInsideBounds(cell: GridPoint, bounds: GridBounds): boolean {
  return (
    cell.x >= bounds.min.x &&
    cell.x <= bounds.max.x &&
    cell.y >= bounds.min.y &&
    cell.y <= bounds.max.y &&
    cell.z >= bounds.min.z &&
    cell.z <= bounds.max.z
  );
}

function hasFaceContact(
  cells: readonly GridPoint[],
  occupied: ReadonlySet<string>,
): boolean {
  for (const cell of cells) {
    for (const neighbor of FACE_NEIGHBORS) {
      if (
        occupied.has(
          cellKey({
            x: cell.x + neighbor.x,
            y: cell.y + neighbor.y,
            z: cell.z + neighbor.z,
          }),
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

export function rotatedSize(
  size: PlacementSize,
  rotation: QuarterTurn,
): PlacementSize | null {
  if (!isValidSize(size) || !isValidRotation(rotation)) {
    return null;
  }
  const swapsWidthAndDepth = rotation === 1 || rotation === 3;
  return {
    width: swapsWidthAndDepth ? size.depth : size.width,
    height: size.height,
    depth: swapsWidthAndDepth ? size.width : size.depth,
  };
}

export function placementCells(placement: PlacedPart): readonly GridPoint[] {
  if (!isValidPlacement(placement)) {
    return [];
  }
  const size = rotatedSize(placement.size, placement.rotation);
  if (size === null) {
    return [];
  }
  const cells: GridPoint[] = [];
  for (let x = 0; x < size.width; x += 1) {
    for (let y = 0; y < size.height; y += 1) {
      for (let z = 0; z < size.depth; z += 1) {
        cells.push({
          x: placement.origin.x + x,
          y: placement.origin.y + y,
          z: placement.origin.z + z,
        });
      }
    }
  }
  return cells;
}

export function canPlacePlacement(
  input: PlacementInput,
  existing: readonly PlacedPart[],
  bounds: GridBounds,
): PlaceResult {
  const invalid: PlaceResult = { ok: false, code: "INVALID_INPUT" };
  if (
    !isValidPlacement(input) ||
    !isValidBounds(bounds) ||
    !Array.isArray(existing) ||
    existing.some((placement) => !isValidPlacement(placement))
  ) {
    return invalid;
  }

  const cells = placementCells(input);
  if (cells.length === 0) return invalid;

  if (cells.some((cell) => !isInsideBounds(cell, bounds))) {
    return { ok: false, code: "OUT_OF_BOUNDS" };
  }

  const occupied = new Set<string>();
  for (const placement of existing) {
    for (const cell of placementCells(placement)) {
      occupied.add(cellKey(cell));
    }
  }

  if (cells.some((cell) => occupied.has(cellKey(cell)))) {
    return { ok: false, code: "OVERLAP" };
  }

  if (input.origin.y !== bounds.min.y && !hasFaceContact(cells, occupied)) {
    return { ok: false, code: "NO_CONTACT" };
  }

  return { ok: true, placement: copyPlacement(input), cells };
}

export function removeLastPlacement(
  existing: readonly PlacedPart[],
): readonly PlacedPart[] {
  if (!Array.isArray(existing)) return [];
  return existing.slice(0, -1);
}
