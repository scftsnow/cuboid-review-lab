import type { FoldResult, Vec3 } from "./netFold";
import type { NetFace, NetLayout, Point2 } from "./netLayout";
import { validateNetLayout } from "./netLayout";
import { rectOf } from "./netLayoutGeometry";

type FlatCorners = readonly [Point2, Point2, Point2, Point2];
type Corners = readonly [Vec3, Vec3, Vec3, Vec3];
type Pose = { origin: Vec3; u: Vec3; v: Vec3 };
type Link = { otherId: string; a: Point2; b: Point2 };
type TreeEdge = { parent: string; child: string; a: Point2; b: Point2 };
type FinalPose = { ok: true; pose: Pose } | { ok: false };

const EPS = 1e-7;
const X: Vec3 = { x: 1, y: 0, z: 0 };
const Y: Vec3 = { x: 0, y: 1, z: 0 };
const IDENTITY: Pose = { origin: { x: 0, y: 0, z: 0 }, u: X, v: Y };

const add = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x + b.x,
  y: a.y + b.y,
  z: a.z + b.z,
});
const sub = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});
const scale = (a: Vec3, k: number): Vec3 => ({
  x: a.x * k,
  y: a.y * k,
  z: a.z * k,
});
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const length = (a: Vec3): number => Math.sqrt(dot(a, a));
const unit = (a: Vec3): Vec3 =>
  length(a) <= EPS ? X : scale(a, 1 / length(a));
const cornersOf = (values: Vec3[]): Corners => [
  values[0] as Vec3,
  values[1] as Vec3,
  values[2] as Vec3,
  values[3] as Vec3,
];

function pointAt(pose: Pose, p: Point2): Vec3 {
  return add(pose.origin, add(scale(pose.u, p.x), scale(pose.v, p.y)));
}

function rotateAround(p: Vec3, pivot: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const r = sub(p, pivot);
  return add(
    add(add(scale(r, cos), scale(cross(axis, r), sin)), pivot),
    scale(axis, dot(axis, r) * (1 - cos)),
  );
}

function rotatePose(pose: Pose, pivot: Vec3, axis: Vec3, angle: number): Pose {
  const zero: Vec3 = { x: 0, y: 0, z: 0 };
  return {
    origin: rotateAround(pose.origin, pivot, axis, angle),
    u: rotateAround(pose.u, zero, axis, angle),
    v: rotateAround(pose.v, zero, axis, angle),
  };
}

function flatCornersOf(face: NetFace): FlatCorners | null {
  const rect = rectOf(face);
  if (!rect) return null;
  return [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom },
  ];
}

function buildTree(
  faces: readonly NetFace[],
  sharedEdges: readonly {
    a: { faceId: string };
    b: { faceId: string };
    segment: readonly [Point2, Point2];
  }[],
): TreeEdge[] {
  const validIds = new Set(faces.map((face) => face.id));
  const adjacency = new Map<string, Link[]>();
  for (const edge of sharedEdges) {
    if (!validIds.has(edge.a.faceId) || !validIds.has(edge.b.faceId)) continue;
    const [a, b] = edge.segment;
    adjacency.set(edge.a.faceId, [
      ...(adjacency.get(edge.a.faceId) ?? []),
      { otherId: edge.b.faceId, a, b },
    ]);
    adjacency.set(edge.b.faceId, [
      ...(adjacency.get(edge.b.faceId) ?? []),
      { otherId: edge.a.faceId, a, b },
    ]);
  }
  const root = rootIdOf(validIds);
  if (root === undefined) return [];
  const visited = new Set([root]);
  const queue = [root];
  const tree: TreeEdge[] = [];
  for (let index = 0; index < queue.length; index += 1) {
    const parent = queue[index] as string;
    for (const link of adjacency.get(parent) ?? []) {
      if (visited.has(link.otherId)) continue;
      visited.add(link.otherId);
      queue.push(link.otherId);
      tree.push({ parent, child: link.otherId, a: link.a, b: link.b });
    }
  }
  return tree;
}

function rootIdOf(ids: ReadonlySet<string>): string | undefined {
  return [...ids].sort((a, b) => a.localeCompare(b))[0];
}

function finalPoseOf(corners: readonly Vec3[], flat: FlatCorners): FinalPose {
  const [f0, f1, , f3] = corners;
  if (!f0 || !f1 || !f3) return { ok: false };
  const dx = flat[1].x - flat[0].x;
  const dy = flat[3].y - flat[0].y;
  if (Math.abs(dx) <= EPS || Math.abs(dy) <= EPS) return { ok: false };
  const u = scale(sub(f1, f0), 1 / dx);
  const v = scale(sub(f3, f0), 1 / dy);
  const origin = sub(f0, add(scale(u, flat[0].x), scale(v, flat[0].y)));
  return { ok: true, pose: { origin, u, v } };
}

function offHingeCorner(flat: FlatCorners, a: Point2, b: Point2): Point2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let best = flat[0] as Point2;
  let bestDistance = -1;
  for (const corner of flat) {
    const distance = Math.abs(dx * (corner.y - a.y) - dy * (corner.x - a.x));
    if (distance > bestDistance) {
      best = corner;
      bestDistance = distance;
    }
  }
  return best;
}

function hingeAngle(
  parent: Pose,
  child: Pose,
  flat: FlatCorners,
  a: Point2,
  b: Point2,
): number {
  const pivot = pointAt(parent, a);
  const axis = unit(sub(pointAt(parent, b), pivot));
  const sample = offHingeCorner(flat, a, b);
  const radial = (value: Vec3): Vec3 => {
    const fromPivot = sub(value, pivot);
    return sub(fromPivot, scale(axis, dot(fromPivot, axis)));
  };
  const before = radial(pointAt(parent, sample));
  const after = radial(pointAt(child, sample));
  if (length(before) <= EPS || length(after) <= EPS) return 0;
  return Math.atan2(dot(cross(before, after), axis), dot(before, after));
}

export function evaluateNetHinges(
  layout: NetLayout,
  fold: FoldResult,
  progress: number,
): ReadonlyMap<string, Corners> {
  const amount = Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : 0;
  const flats = new Map<string, FlatCorners>();
  for (const face of layout?.faces ?? []) {
    const flat = flatCornersOf(face);
    if (flat) flats.set(face.id, flat);
  }
  const poses = new Map<string, Pose>();
  const result = new Map<string, Corners>();
  if (flats.size === 0) return result;
  for (const [id, flat] of flats) {
    const corners = cornersOf(flat.map((p) => ({ ...p, z: 0 })));
    result.set(id, corners);
  }

  const sharedEdges = validateNetLayout(layout, "partial").sharedEdges;
  const tree = buildTree(layout.faces, sharedEdges);
  const finalPoses = new Map<string, Pose>();
  for (const face of fold.faces) {
    const flat = flats.get(face.faceId);
    if (!flat || finalPoses.has(face.faceId)) continue;
    const found = finalPoseOf(face.corners, flat);
    if (found.ok) finalPoses.set(face.faceId, found.pose);
  }
  const root = rootIdOf(new Set(flats.keys()));
  if (root !== undefined) poses.set(root, IDENTITY);
  for (const edge of tree) {
    const parentPose = poses.get(edge.parent) ?? IDENTITY;
    let pose = parentPose;
    const parentFinal = finalPoses.get(edge.parent);
    const childFinal = finalPoses.get(edge.child);
    const flat = flats.get(edge.child);
    if (parentFinal && childFinal && flat) {
      const angle = hingeAngle(parentFinal, childFinal, flat, edge.a, edge.b);
      if (Math.abs(angle) > EPS) {
        const pivot = pointAt(parentPose, edge.a);
        const axis = unit(sub(pointAt(parentPose, edge.b), pivot));
        pose = rotatePose(parentPose, pivot, axis, angle * amount);
      }
    }
    poses.set(edge.child, pose);
  }
  for (const [id, flat] of flats) {
    const pose = poses.get(id) ?? IDENTITY;
    result.set(id, cornersOf(flat.map((p) => pointAt(pose, p))));
  }
  return result;
}
