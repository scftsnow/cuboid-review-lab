import { describe, expect, it } from "vitest";
import { foldNetLayout, type Vec3 } from "../../src/geometry/netFold";
import { evaluateNetHinges } from "../../src/geometry/netHingePose";
import {
  validateNetLayout,
  type NetFace,
  type NetLayout,
  type Point2,
} from "../../src/geometry/netLayout";
import {
  workshopNetCases,
  type WorkshopNetKind,
} from "../../src/lesson/workshopNetCases";

type Corners = readonly [Vec3, Vec3, Vec3, Vec3];

const AMOUNTS = [0, 0.25, 0.5, 0.75, 1] as const;
const EPS = 1e-6;

function flatCorners(face: NetFace): readonly Point2[] {
  const { x, y } = face.origin;
  const { width, height } = face.size;
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
}

function distance2D(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distance3D(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function dot3D(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function edge2D(flat: readonly Point2[], index: number): Point2 {
  const from = flat[index] as Point2;
  const to = flat[(index + 1) % 4] as Point2;
  return { x: to.x - from.x, y: to.y - from.y };
}

function edge3D(corners: Corners, index: number): Vec3 {
  const from = corners[index] as Vec3;
  const to = corners[(index + 1) % 4] as Vec3;
  return { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
}

function closeTo(actual: number, expected: number, label: string): void {
  expect(Math.abs(actual - expected), label).toBeLessThanOrEqual(EPS);
}

function expectPointClose(actual: Vec3, expected: Vec3, label: string): void {
  closeTo(actual.x, expected.x, `${label} x`);
  closeTo(actual.y, expected.y, `${label} y`);
  closeTo(actual.z, expected.z, `${label} z`);
}

function expectFiniteCorners(corners: Corners, label: string): void {
  corners.forEach((corner, index) => {
    expect(Number.isFinite(corner.x), `${label} corner ${index} x`).toBe(true);
    expect(Number.isFinite(corner.y), `${label} corner ${index} y`).toBe(true);
    expect(Number.isFinite(corner.z), `${label} corner ${index} z`).toBe(true);
  });
}

function expectRigidFace(
  flat: readonly Point2[],
  corners: Corners,
  label: string,
): void {
  for (let i = 0; i < 4; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      closeTo(
        distance3D(corners[i] as Vec3, corners[j] as Vec3),
        distance2D(flat[i] as Point2, flat[j] as Point2),
        `${label} distance ${i}-${j}`,
      );
    }
  }
  for (let index = 0; index < 4; index += 1) {
    const flatEdge = edge2D(flat, index);
    const flatNext = edge2D(flat, (index + 1) % 4);
    const posedEdge = edge3D(corners, index);
    const posedNext = edge3D(corners, (index + 1) % 4);
    closeTo(
      dot3D(posedEdge, posedNext),
      flatEdge.x * flatNext.x + flatEdge.y * flatNext.y,
      `${label} corner ${index} relationship`,
    );
  }
}

function nearestCornerIndex(
  point: Point2,
  flat: readonly Point2[],
  label: string,
): number {
  let index = 0;
  let best = distance2D(point, flat[0] as Point2);
  flat.forEach((corner, candidate) => {
    const distance = distance2D(point, corner);
    if (distance < best) {
      index = candidate;
      best = distance;
    }
  });
  closeTo(best, 0, `${label} hinge endpoint`);
  return index;
}

function expectHingesJoined(
  layout: NetLayout,
  posed: ReadonlyMap<string, Corners>,
  label: string,
): void {
  const byId = new Map(layout.faces.map((face) => [face.id, face]));
  const edges = validateNetLayout(layout, "partial").sharedEdges;
  expect(edges.length, `${label} canonical shared edge count`).toBeGreaterThan(
    0,
  );
  for (const edge of edges) {
    const first = byId.get(edge.a.faceId);
    const second = byId.get(edge.b.faceId);
    if (!first || !second) {
      throw new Error(`${label} shared edge references an unknown face`);
    }
    const firstCorners = posed.get(first.id);
    const secondCorners = posed.get(second.id);
    if (!firstCorners || !secondCorners) {
      throw new Error(`${label} shared edge has no posed face`);
    }
    const firstFlat = flatCorners(first);
    const secondFlat = flatCorners(second);
    const firstStart = nearestCornerIndex(edge.segment[0], firstFlat, label);
    const firstEnd = nearestCornerIndex(edge.segment[1], firstFlat, label);
    const secondStart = nearestCornerIndex(edge.segment[0], secondFlat, label);
    const secondEnd = nearestCornerIndex(edge.segment[1], secondFlat, label);
    const hinge = `${label} hinge ${first.id}-${second.id}`;
    expectPointClose(
      firstCorners[firstStart] as Vec3,
      secondCorners[secondStart] as Vec3,
      `${hinge} start`,
    );
    expectPointClose(
      firstCorners[firstEnd] as Vec3,
      secondCorners[secondEnd] as Vec3,
      `${hinge} end`,
    );
  }
}

function expectPose(layout: NetLayout, amount: number, label: string): void {
  expect(Number.isFinite(amount), `${label} finite amount`).toBe(true);
  const folded = foldNetLayout(layout);
  expect(folded.ok, `${label} fold`).toBe(true);
  expect(validateNetLayout(layout).ok, `${label} net`).toBe(true);
  const posed = evaluateNetHinges(layout, folded, amount);
  expect(posed.size, `${label} face count`).toBe(layout.faces.length);
  for (const face of layout.faces) {
    const corners = posed.get(face.id);
    if (!corners) throw new Error(`${label} missing ${face.id}`);
    const flat = flatCorners(face);
    expectFiniteCorners(corners, `${label} ${face.id}`);
    expectRigidFace(flat, corners, `${label} ${face.id}`);
    if (amount === 0) {
      flat.forEach((point, index) => {
        expectPointClose(
          corners[index] as Vec3,
          { x: point.x, y: point.y, z: 0 },
          `${label} ${face.id} flat ${index}`,
        );
      });
    }
  }
  expectHingesJoined(layout, posed, label);
  if (amount === 1) {
    expect(new Set(folded.faces.map((item) => item.plane)).size).toBe(6);
  }
}

function expectClassification(kind: WorkshopNetKind): void {
  const cases = workshopNetCases(kind);
  expect(cases.classify).toHaveLength(4);
  const classifications = cases.classify.map((layout) => {
    const folded = foldNetLayout(layout);
    return (
      folded.ok && validateNetLayout(layout).ok && folded.faces.length === 6
    );
  });
  expect(classifications).toEqual([true, true, false, false]);

  const overlaps = cases.classify.slice(2);
  cases.classify.forEach((layout, index) => {
    expect(classifications[index], `${kind} classify ${index}`).toBe(index < 2);
  });
  for (const [index, layout] of overlaps.entries()) {
    const reasons = foldNetLayout(layout).reasons.map((reason) => reason.code);
    expect(reasons, `${kind} overlapping candidate ${index + 3}`).toContain(
      "FACE_OVERLAP_3D",
    );
    expect(reasons, `${kind} connected candidate ${index + 3}`).not.toContain(
      "DISCONNECTED_FACE",
    );
  }
}

describe("evaluateNetHinges", () => {
  for (const kind of ["cube", "cuboid"] as const) {
    it(`keeps ${kind} faces rigid and genuine hinges joined through finite stages`, () => {
      const cases = workshopNetCases(kind);
      for (const [index, layout] of cases.observe.slice(0, 2).entries()) {
        for (const amount of AMOUNTS) {
          expectPose(layout, amount, `${kind} observe ${index} at ${amount}`);
        }
      }
    });
  }

  it("separates two valid nets from two connected overlapping candidates", () => {
    expectClassification("cube");
    expectClassification("cuboid");
  });
});
