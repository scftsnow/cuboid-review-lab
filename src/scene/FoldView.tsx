import { useEffect, useMemo, useState, type ReactElement } from "react";
import * as THREE from "three";
import { evaluateNetHinges } from "../geometry/netHingePose";
import { validateNetLayout } from "../geometry/netLayout";
import { NetFoldDiagram } from "./NetFoldDiagram";
import Viewport from "./Viewport";
import { SOLID_PART_COLORS } from "./solidScene";
import type { StudyDisplay } from "./studyDisplay";
import { useStudyDisplay } from "./useStudyDisplay";
import "./foldView.css";

type Hinges = ReturnType<typeof evaluateNetHinges>;
type LayoutArg = Parameters<typeof evaluateNetHinges>[0];
type FoldArg = Parameters<typeof evaluateNetHinges>[1];
// prettier-ignore
type Model = { P2:[number,number]; P3:[number,number,number]; Face:{id:string;corners:Model['P3'][]}; Member:{faceId:string;index:number}; Group:{target:string;aliases:string[];members:Model['Member'][]}; Groups:{groups:Model['Group'][];byMember:Map<string,Model['Group']>;byAlias:Map<string,Model['Group']>}; Part:{kind:'face'|'edge'|'vertex';alias:string;testId:string;foldedId:string;faceId:string;indices:readonly number[];dash?:number;object:THREE.Mesh}; Scene:{scene:THREE.Scene;parts:Model['Part'][];pickables:readonly THREE.Object3D[];hasFold:boolean;workbenchScale:number}; Corr:{face:Map<string,string>;edge:Map<string,string>;vertex:Map<string,string>}; Layout:{faces?:unknown;kind?:unknown;sideLengths?:unknown}; FoldResult:{ok?:unknown;reasons?:unknown;faces?:unknown;correspondence?:unknown;correspondences?:unknown}; Props:{layout:Model['Layout']|null|undefined;foldResult?:Model['FoldResult']|null;foldProgress?:number|null;selectedPartId?:string|null;onSelectPart?:((partId:string|null)=>void)|null;readOnly?:boolean|null} };
export type FoldViewLayout = Model["Layout"];
export type FoldViewFoldResult = Model["FoldResult"];
export const WORKSHOP_NET_STUDY_SCALE = 2.3;
export type FoldViewProps = Model["Props"] & {
  highlightedPartIds?: readonly string[];
  highlightOverlap?: boolean;
  studyDisplay?: StudyDisplay;
  studyScale?: number;
  fixedView?: boolean;
  visible?: boolean;
  diagram?: boolean;
  pickKind?: "edge" | "vertex";
  preferredPartIds?: readonly string[];
};
const emptyPickables: readonly THREE.Object3D[] = [];
const FOLD_SAMPLES = [
  0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1,
] as const;
const FACE_COLOR = 0x74c7ff;
const OVERLAP_COLOR = 0xff2d2d;
// prettier-ignore
const CAMERA = { position: [7, 5, 9] as const, target: [0, 0, 0] as const, fov: 50 }, UP = new THREE.Vector3(0, 1, 0), HIGHLIGHT = 0xff7a3d;
// prettier-ignore
const REASONS: Record<string, string> = { INVALID_INPUT: "전개도 형식이 올바르지 않습니다.", EMPTY_LAYOUT: "배치에 면이 없습니다.", DISCONNECTED_FACE: "연결되지 않은 면이 있습니다.", EDGE_LENGTH_MISMATCH: "맞닿는 변의 길이가 다릅니다.", OVERLAP_2D: "전개도 면이 겹쳤습니다.", FACE_OVERLAP_3D: "접힌 면이 같은 자리에 겹칩니다.", UNMATCHED_EDGE: "모서리가 짝을 이루지 못했습니다.", UNMATCHED_VERTEX: "꼭짓점이 짝을 이루지 못했습니다." };
// prettier-ignore
const EMPTY_GROUPS: Model['Groups'] = { groups: [], byMember: new Map(), byAlias: new Map() }, emptyCorr = (): Model['Corr'] => ({ face: new Map(), edge: new Map(), vertex: new Map() }), rec = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null, num = (value: unknown, fallback = 0): number => { const parsed = typeof value === "number" ? value : Number(value); return Number.isFinite(parsed) ? parsed : fallback; }, vec2 = (value: unknown, a = "x", b = "y"): Model['P2'] | null => { const item = rec(value); return Array.isArray(value) ? [num(value[0]), num(value[1])] : item && (a in item || b in item) ? [num(item[a]), num(item[b])] : null; }, first = (value: unknown): string | null => typeof value === "string" ? (value || null) : Array.isArray(value) ? (value.find((item): item is string => typeof item === "string" && item.length > 0) ?? null) : null;

// prettier-ignore
function facesOf(layout: Model['Layout'] | null | undefined): Model['Face'][] | null {
  const root = rec(layout);
  if (!root || !Array.isArray(root.faces) || (root.kind !== "cube" && root.kind !== "cuboid")) return null;
  const sides = root.sideLengths;
  if (!Array.isArray(sides) || sides.length !== 3 || !sides.every((side) => num(side) > 0)) return null;
  if (root.kind === "cube" && !sides.every((side) => Math.abs(num(side) - num(sides[0])) < 1e-6)) return null;
  const ids = new Set<string>(), faces: Model['Face'][] = [];
  for (const entry of root.faces) {
    const item = rec(entry), id = item?.id, origin = vec2(item?.origin), size = vec2(item?.size, "width", "height") ?? vec2(item?.size, "w", "h");
    if (typeof id !== "string" || !id || ids.has(id) || !origin || !size || size[0] <= 0 || size[1] <= 0) return null;
    const turn = ((Math.round(num(item?.quarterTurns)) % 4) + 4) % 4, w = turn % 2 === 1 ? size[1] : size[0], h = turn % 2 === 1 ? size[0] : size[1], [x, y] = origin;
    faces.push({ id, corners: [[x, y, 0], [x + w, y, 0], [x + w, y + h, 0], [x, y + h, 0]] });
    ids.add(id);
  }
  return faces;
}

// prettier-ignore
function foldArgOf(result: unknown): FoldArg { const root = rec(result), link = rec(root?.correspondence) ?? rec(root?.correspondences), list = (value: unknown): unknown[] => Array.isArray(value) ? value : []; return { ok: root ? root.ok !== false : false, reasons: list(root?.reasons), faces: list(root?.faces), correspondence: { faces: list(link?.faces), edges: list(link?.edges), vertices: list(link?.vertices) } } as unknown as FoldArg; }

// prettier-ignore
function groupsOf(faces: Model['Face'][], result: unknown, kind: "edge" | "vertex"): Model['Groups'] {
  const groups = new Map<string, Model['Group']>(), byMember = new Map<string, Model['Group']>(), byAlias = new Map<string, Model['Group']>(), root = rec(result), link = rec(root?.correspondence) ?? rec(root?.correspondences), entries = kind === "edge" ? link?.edges : link?.vertices;
  const addAlias = (group: Model['Group'], alias: string): void => { group.aliases.push(alias); byAlias.set(alias, group); }, register = (group: Model['Group'], faceId: string, index: number): void => { const key = faceId + ":" + index; if (byMember.has(key)) return; group.members.push({ faceId, index }); byMember.set(key, group); };
  if (Array.isArray(entries)) for (const entry of entries) {
    const item = rec(entry), target = first(kind === "edge" ? item?.foldedEdgeId : item?.foldedVertexId);
    if (!target) continue;
    const group = groups.get(target) ?? { target, aliases: [], members: [] }, faceIds = Array.isArray(item?.faceIds) ? item.faceIds.filter((id): id is string => typeof id === "string") : [];
    groups.set(target, group);
    addAlias(group, target);
    if (faceIds.length > 0) addAlias(group, (kind === "edge" ? "E:" : "V:") + [...new Set(faceIds)].sort().join(":"));
    for (const position of Array.isArray(item?.positions2d) ? item.positions2d : []) {
      const part = rec(position), faceId = first(part?.faceId);
      if (faceId) register(group, faceId, num(kind === "edge" ? part?.edgeIndex : part?.vertexIndex));
    }
  }
  const name = kind === "edge" ? "edge" : "vertex", short = kind === "edge" ? "e" : "v";
  for (const face of faces) for (let index = 0; index < 4; index += 1) {
    const key = face.id + ":" + index;
    let group = byMember.get(key);
    if (!group) { const target = face.id + ":" + short + index; group = { target, aliases: [], members: [] }; groups.set(target, group); register(group, face.id, index); }
    addAlias(group, face.id + ":" + name + ":" + index);
    addAlias(group, face.id + ":" + short + ":" + index);
  }
  return { groups: [...groups.values()], byMember, byAlias };
}

// prettier-ignore
function corrOf(result: unknown, faces: Model['Face'][], edges: Model['Groups'], vertices: Model['Groups']): Model['Corr'] { const corr = emptyCorr(), root = rec(result), link = rec(root?.correspondence) ?? rec(root?.correspondences); for (const face of faces) corr.face.set(face.id, face.id); if (Array.isArray(link?.faces)) for (const entry of link.faces) { const item = rec(entry), id = first(item?.faceId), target = first(item?.foldedFaceId); if (id && target) corr.face.set(id, target); } for (const group of edges.groups) for (const alias of group.aliases) corr.edge.set(alias, group.target); for (const group of vertices.groups) for (const alias of group.aliases) corr.vertex.set(alias, group.target); return corr; }
// prettier-ignore
function highlightedOf(selected: string | null, corr: Model['Corr']): Set<string> { const out = new Set<string>(); if (!selected) return out; out.add(selected); for (const map of [corr.face, corr.edge, corr.vertex]) { const direct = map.get(selected); if (direct) out.add(direct); for (const [key, value] of map) if (key === selected || value === selected) out.add(key); } return out; }

// prettier-ignore
const overlapIdsOf = (faces: Model['Face'][], root: Record<string, unknown> | null, corr: Model['Corr']): Set<string> => {
  const reasons = root && Array.isArray(root.reasons) ? root.reasons : [];
  const ids = new Set(reasons.flatMap((reason) => { const item = rec(reason); return first(item?.code) === "FACE_OVERLAP_3D" && Array.isArray(item?.faceIds) ? item.faceIds.filter((id): id is string => typeof id === "string" && id.length > 0) : []; }));
  return new Set(faces.flatMap((face) => { const foldedId = corr.face.get(face.id) ?? face.id; return ids.has(face.id) || ids.has(foldedId) ? [face.id, foldedId] : []; }));
};

// prettier-ignore
const cornerOf = (corner: { x: number; y: number; z: number } | undefined): Model['P3'] => corner ? [corner.x, -corner.y, corner.z] : [0, 0, 0];
// prettier-ignore
const flatCornerOf = (point: Model['P3']): Model['P3'] => [point[0], -point[1], point[2]];
// prettier-ignore
const DASHES = [0, 1, 2] as const;
// prettier-ignore
const mixPoint = (a: Model['P3'], b: Model['P3'], amount: number): Model['P3'] => [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];
// prettier-ignore
const pointsFor = (part: Model['Part'], poses: Hinges, shift: (point: Model['P3']) => Model['P3'], solidFold = false): Model['P3'][] => { const corners = poses.get(part.faceId); const base = part.indices.map((index) => shift(cornerOf(corners?.[index]))); if (part.dash === undefined || base.length < 2) return base; const gap = solidFold ? 0 : 0.08; const from = part.dash / 3 + (part.dash === 0 ? 0 : gap / 2), to = (part.dash + 1) / 3 - (part.dash === 2 ? 0 : gap / 2); const a = base[0] ?? ([0, 0, 0] as Model['P3']), b = base[1] ?? a; return [mixPoint(a, b, from), mixPoint(a, b, to)]; };
// prettier-ignore
function setFace(mesh: THREE.Mesh, points: Model['P3'][]): void { const attribute = mesh.geometry.getAttribute("position") as THREE.BufferAttribute; (attribute.array as Float32Array).set([...points[0], ...points[1], ...points[2], ...points[0], ...points[2], ...points[3]]); attribute.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere(); }
// prettier-ignore
function place(mesh: THREE.Mesh, from: Model['P3'], to: Model['P3']): void { const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a); mesh.position.copy(a.add(b).multiplyScalar(0.5)); mesh.scale.set(1, Math.max(direction.length(), 0.0001), 1); mesh.quaternion.setFromUnitVectors(UP, direction.normalize()); }

function centerOfTravel(points: readonly Model["P3"][]): Model["P3"] {
  if (points.length === 0) return [0, 0, 0];
  const bounds = new THREE.Box3().setFromPoints(
    points.map((point) => new THREE.Vector3(...point)),
  );
  const center = bounds.getCenter(new THREE.Vector3());
  return [center.x, center.y, center.z];
}

// prettier-ignore
function build(faces: Model['Face'][], edges: Model['Groups'], vertices: Model['Groups'], corr: Model['Corr'], endpoint: Hinges, travel: readonly Model['P3'][], center: Model['P3'], foldLines: ReadonlySet<string>, lit: boolean, foldOk: boolean): Model['Scene'] {
  const all = travel.length > 0 ? travel : [...faces.flatMap((face) => face.corners.map(flatCornerOf)), ...[...endpoint.values()].flatMap((corners) => corners.map(cornerOf))];
  const bounds = new THREE.Box3().setFromPoints(all.map((point) => new THREE.Vector3(...point)));
  const shift = (point: Model['P3']): Model['P3'] => [point[0] - center[0], point[1] - center[1], point[2] - center[2]];
  const size = bounds.getSize(new THREE.Vector3()), largest = Math.max(size.x, size.y, size.z, 1);
  const workbenchScale = lit ? Math.min(0.82, 1.3 / largest) : 0.82, edgeRadius = Math.max(0.02, Math.min(0.075, largest * 0.006)), vertexRadius = edgeRadius * 1.65;
  const scene = new THREE.Scene(), group = new THREE.Group(), parts: Model['Part'][] = [];
  scene.add(group);
  if (lit) { const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(3, 7, 4); scene.add(light, new THREE.HemisphereLight(0xffffff, 0xa2b5cf, 1.45)); }
  const mesh = (geometry: THREE.BufferGeometry, color: number | string, pickId: string, basic = false): THREE.Mesh => { const item = new THREE.Mesh(geometry, basic ? new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide })); item.userData.pickId = pickId; group.add(item); return item; };
  for (const face of faces) { const foldedId = corr.face.get(face.id) ?? face.id, item = mesh(new THREE.BufferGeometry(), FACE_COLOR, foldedId); item.geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(18), 3)); parts.push({ kind: "face", alias: foldedId, testId: face.id, foldedId, faceId: face.id, indices: [0, 1, 2, 3], object: item }); }
  for (const info of edges.groups) for (const member of info.members) {
    const testId = member.faceId + ":edge:" + member.index, dashed = foldLines.has(testId), indices = [member.index, (member.index + 1) % 4] as const, radius = edgeRadius * (dashed ? 0.9 : 1);
    for (const dash of dashed ? DASHES : [undefined]) {
      const item = mesh(new THREE.CylinderGeometry(radius, radius, 1, 8), SOLID_PART_COLORS.edge, info.target, true);
      parts.push({ kind: "edge", alias: info.target, testId: dash === undefined ? testId : testId + ":dash" + dash, foldedId: info.target, faceId: member.faceId, indices, dash, object: item });
    }
  }
  for (const info of vertices.groups) for (const member of info.members) {
    const item = mesh(new THREE.SphereGeometry(vertexRadius, 12, 12), SOLID_PART_COLORS.vertex, info.target, true);
    parts.push({ kind: "vertex", alias: info.target, testId: member.faceId + ":vertex:" + member.index, foldedId: info.target, faceId: member.faceId, indices: [member.index], object: item });
  }
  for (const part of parts) { const points = pointsFor(part, endpoint, shift); if (part.kind === "face") setFace(part.object, points); else if (part.kind === "edge") place(part.object, points[0], points[1]); else part.object.position.set(...points[0]); }
  if (!lit) group.scale.setScalar(1 / largest);
  return { scene, parts, pickables: parts.map((part) => part.object), hasFold: foldOk && endpoint.size > 0, workbenchScale };
}

// prettier-ignore
const project = ([x, y, z]: Model['P3'], tilt: number): Model['P2'] => [x * (1 - tilt * 0.13) - z * tilt * 0.87, (x + z) * 0.5 * tilt - y];
// prettier-ignore
function overlayOf(parts: Model['Part'][], poses: Hinges, center: Model['P3'], solidFold: boolean, tilt: number) { const shift = (point: Model['P3']): Model['P3'] => [point[0] - center[0], point[1] - center[1], point[2] - center[2]]; const raw = parts.map((part) => ({ part, points: pointsFor(part, poses, shift, solidFold).map((point) => project(point, tilt)) })), all = raw.flatMap((item) => item.points); if (all.length === 0) return []; const xs = all.map((point) => point[0]), ys = all.map((point) => point[1]); const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys); const scale = Math.min(344 / Math.max(maxX - minX, 1), 232 / Math.max(maxY - minY, 1)), dx = 200 - ((minX + maxX) / 2) * scale, dy = 140 - ((minY + maxY) / 2) * scale; return raw.map((item) => ({ part: item.part, points: item.points.map(([x, y]) => [x * scale + dx, y * scale + dy] as Model['P2']) })); }

// prettier-ignore
export default function FoldView({ layout, foldResult, foldProgress, selectedPartId, highlightedPartIds, highlightOverlap, onSelectPart, readOnly, studyDisplay, studyScale = WORKSHOP_NET_STUDY_SCALE, fixedView = false, visible = true, diagram = false, pickKind, preferredPartIds }: FoldViewProps): ReactElement {
  const [retry, setRetry] = useState(0), [buildFailed, setBuildFailed] = useState(false);
  const faces = useMemo(() => facesOf(layout), [layout]);
  const root = rec(foldResult), ok = root ? root.ok !== false : false, progress = Math.min(1, Math.max(0, num(foldProgress)));
  const selected = typeof selectedPartId === "string" && selectedPartId.trim() ? selectedPartId : null;
  const showOverlap = Boolean(highlightOverlap) && progress >= 0.95 && !selected;
  const foldArg = useMemo(() => foldArgOf(root), [root]);
  const layoutArg = useMemo(() => (faces ? (layout as unknown as LayoutArg) : null), [faces, layout]);
  const endpoint = useMemo(() => (layoutArg ? evaluateNetHinges(layoutArg, foldArg, 1) : new Map() as Hinges), [layoutArg, foldArg]);
  const travel = useMemo(() => {
    if (!layoutArg) return [] as Model['P3'][];
    return FOLD_SAMPLES.flatMap((amount) => {
      const poses = amount === 1 ? endpoint : evaluateNetHinges(layoutArg, foldArg, amount);
      return [...poses.values()].flatMap((corners) => corners.map(cornerOf));
    });
  }, [layoutArg, foldArg, endpoint]);
  const center = useMemo(() => centerOfTravel(travel), [travel]);
  const edges = useMemo(() => (faces ? groupsOf(faces, root, "edge") : EMPTY_GROUPS), [faces, root]);
  const vertices = useMemo(() => (faces ? groupsOf(faces, root, "vertex") : EMPTY_GROUPS), [faces, root]);
  const corr = useMemo(() => (faces ? corrOf(root, faces, edges, vertices) : emptyCorr()), [root, faces, edges, vertices]);
  const overlapIds = useMemo(() => overlapIdsOf(faces ?? [], root, corr), [faces, root, corr]);
  const foldLines = useMemo(() => { const lines = new Set<string>(); if (layoutArg) for (const edge of validateNetLayout(layoutArg, "partial").sharedEdges) { lines.add(edge.a.faceId + ":edge:" + edge.a.edgeIndex); lines.add(edge.b.faceId + ":edge:" + edge.b.edgeIndex); } return lines; }, [layoutArg]);
  const scene = useMemo(() => { if (!faces) return null; try { return build(faces, edges, vertices, corr, endpoint, travel, center, foldLines, !studyDisplay, ok); } catch { return null; } }, [faces, edges, vertices, corr, endpoint, travel, center, foldLines, retry, studyDisplay, ok]);
  useEffect(() => { setBuildFailed(scene === null); }, [scene]);
  const poses = useMemo(() => (layoutArg ? evaluateNetHinges(layoutArg, foldArg, progress) : endpoint), [layoutArg, foldArg, progress, endpoint]);
  const solidFold = ok && progress === 1;
  const highlighted = useMemo(() => {
    if (!scene || buildFailed) return new Set<string>();
    return new Set([selected, ...(highlightedPartIds ?? [])].flatMap((id) => [...highlightedOf(id, corr)]));
  }, [scene, buildFailed, selected, highlightedPartIds, corr]);
  useEffect(() => {
    if (!scene) return;
    const shift = (point: Model['P3']): Model['P3'] => [point[0] - center[0], point[1] - center[1], point[2] - center[2]];
    for (const part of scene.parts) {
      const points = pointsFor(part, poses, shift, solidFold);
      if (part.kind === "face") setFace(part.object, points);
      else if (part.kind === "edge") place(part.object, points[0], points[1]);
      else part.object.position.set(...points[0]);
      const material = part.object.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
      const overlap = showOverlap && part.kind === "face" && overlapIds.has(part.faceId);
      const marked = highlighted.has(part.alias) || highlighted.has(part.foldedId);
      const color = overlap ? OVERLAP_COLOR : marked ? HIGHLIGHT : part.kind === "face" ? FACE_COLOR : SOLID_PART_COLORS[part.kind];
      material.color.set(color);
      if (material.userData.overlap !== overlap) {
        material.depthTest = !overlap;
        material.depthWrite = !overlap;
        material.needsUpdate = true;
        part.object.renderOrder = overlap ? 1000 : 0;
        if (material instanceof THREE.MeshStandardMaterial) material.emissive.set(overlap ? OVERLAP_COLOR : 0x000000);
        material.userData.overlap = overlap;
      }
    }
    if (visible) studyDisplay?.refreshBounds?.();
  }, [scene, poses, center, highlighted, solidFold, studyDisplay, visible, showOverlap, overlapIds]);
  const tilt = diagram ? progress : 1;
  const overlay = useMemo(() => (scene ? overlayOf(scene.parts, poses, center, solidFold, tilt) : []), [scene, poses, center, solidFold, tilt]);
  const reasons = root && Array.isArray(root.reasons) ? root.reasons : [];
  const previewFeedbackHidden = Boolean(studyDisplay && readOnly);
  const state = !ok ? (progress >= 0.95 ? "unclosed" : "flat") : progress <= 0.05 ? "flat" : progress >= 0.95 ? "closed" : "folding";
  const foldLabel = studyDisplay ? "접는 중" : "접는 중 " + Math.round(progress * 100) + "%";
  const stateText = state === "closed" ? "상자 모양" : state === "folding" ? foldLabel : state === "unclosed" ? "아직 상자로 접히지 않아요" : "펼친 모습";
  const select = (id: string) => onSelectPart?.(id);
  useStudyDisplay(visible && !diagram ? studyDisplay : undefined, scene?.scene ?? null, scene?.pickables ?? emptyPickables, { scale: (scene?.workbenchScale ?? 1) * studyScale, fixedRotationCenter: Boolean(studyDisplay), allowRotation: fixedView ? false : undefined, onPick: (id) => { if (id) select(id); } });
  if (!faces) return <section hidden={!visible} className="fold-view" data-error="INVALID_LAYOUT"><p role="alert">전개도 배치가 올바르지 않아 장면을 표시할 수 없습니다.</p></section>;
  if (buildFailed || !scene) return <section hidden={!visible} className="fold-view" data-error="SCENE_INIT_FAILED"><p role="alert">3D 장면을 열지 못했습니다. 창을 다시 열어 주세요.</p><button type="button" onClick={() => setRetry((value) => value + 1)}>다시 열기</button></section>;
  return (
    <section hidden={!visible} className="fold-view" data-on-workbench={studyDisplay ? "" : undefined} data-fold-progress={progress} data-fold-state={state} data-fold-ok={previewFeedbackHidden ? undefined : String(ok)} data-readonly={String(Boolean(readOnly))} data-selected-part-id={selected ?? ""} data-fold-diagram={diagram ? "" : undefined} aria-label="전개도 접기 보기">
      <div className="fold-view__status" data-testid="fold-state">{previewFeedbackHidden ? "전개도 접기 보기" : stateText}</div>
      {diagram ? <NetFoldDiagram parts={overlay} highlighted={progress === 0 ? new Set(highlightedPartIds) : highlighted} preferredIds={preferredPartIds} pickKind={pickKind} onPick={onSelectPart ? select : undefined} flat={progress === 0} /> :
      <div className="fold-view__stage" hidden={!!studyDisplay} style={{ position: "relative", height: 260 }}>
        {!studyDisplay && visible && <Viewport sceneId="fold-view" scene={scene.scene} camera={CAMERA} pickables={scene.pickables} onPick={(id) => { if (id) select(id); }} ariaLabelKo="전개도 접기 3D 장면" />}
        <svg className="fold-view__overlay" viewBox="0 0 400 280" role="group" aria-label="접힌 전개도와 대응 부분" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
          {overlay.map(({ part, points }) => {
            const marked = highlighted.has(part.alias) || highlighted.has(part.foldedId);
            const keySelect = (event: { key: string }) => { if (event.key === "Enter" || event.key === " ") select(part.alias); };
            const common = { "data-part-id": part.alias, "data-correspondence-id": part.foldedId, tabIndex: onSelectPart ? 0 : -1, onKeyDown: keySelect };
            if (part.kind === "face") return <polygon key={part.testId} {...common} points={points.map(([x, y]) => x + "," + y).join(" ")} className={marked ? "is-highlighted" : undefined} data-testid={"fold-face-" + part.testId} onClick={() => select(part.alias)} />;
            if (part.kind === "edge") return <line key={part.testId} {...common} x1={points[0][0]} y1={points[0][1]} x2={points[1][0]} y2={points[1][1]} className={marked ? "is-highlighted" : undefined} data-testid={"fold-edge-" + part.testId} onClick={() => select(part.alias)} />;
            return <circle key={part.testId} {...common} cx={points[0][0]} cy={points[0][1]} r={2.5} className={marked ? "is-highlighted" : undefined} data-testid={"fold-vertex-" + part.testId} onClick={() => select(part.alias)} />;
          })}
          {!previewFeedbackHidden && !ok && reasons.map((reason) => { const item = rec(reason); return vec2(item?.location ?? item?.at ?? item?.position ?? item); }).filter((point): point is Model['P2'] => point !== null).map(([x, y], index) => <circle key={index} cx={200 + x * 24} cy={140 + y * 24} r={6} className="fold-view__issue" data-testid={"fold-issue-" + index} />)}
        </svg>
      </div>}
      {!previewFeedbackHidden && !scene.hasFold && <p data-testid="fold-unavailable">접기 결과가 없어 평면 전개도만 표시합니다.</p>}
      {!previewFeedbackHidden && !ok && reasons.length > 0 && <ul className="fold-view__reasons" data-testid="fold-reasons">{[...new Set(reasons.map((reason) => REASONS[String(typeof reason === "string" ? reason : rec(reason)?.code ?? "")] ?? "면의 위치와 겹침을 확인해 보세요."))].map((message) => <li key={message}>{message}</li>)}</ul>}
    </section>
  );
}
