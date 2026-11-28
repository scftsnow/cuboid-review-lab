import {
  Box3,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector3,
  type Camera,
  type Object3D,
  type Scene,
} from "three";
import { attachScenePointer } from "../scene/pointer";
import type { StudyModel } from "../scene/studyDisplay";
import { benchSurface } from "./workshopRoom";

export type { StudyModel };

export const WORKSHOP_DISPLAY_LIFT = 0.91;

const NARROW_VIEW_NDC_X = -0.48;
const NARROW_VIEW_TARGET_X = -0.2;
const NARROW_VIEW_ASPECT_MAX = 1.35;
const VIEW_MARGIN = 0.82;
type Transform = { position: Vector3; scale: Vector3 };

function fitAxis(value: number, fit: number): number {
  return Math.min(Math.max(value, -VIEW_MARGIN + fit), VIEW_MARGIN - fit);
}

type DisplayFit = {
  center: Vector3;
  offset: Vector3;
  factor: number;
};

function frameBenchDisplay(
  display: Group,
  source: Scene,
  camera: Camera,
  scale: number,
  benchMounted: boolean,
): DisplayFit | null {
  if (
    !benchMounted ||
    !(camera instanceof PerspectiveCamera) ||
    camera.aspect > NARROW_VIEW_ASPECT_MAX
  )
    return null;
  camera.updateMatrixWorld();
  source.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(source);
  if (bounds.isEmpty()) return null;
  const center = source.worldToLocal(bounds.getCenter(new Vector3()));
  const radius =
    Math.max(bounds.getSize(new Vector3()).length() / 2, 0.001) * scale;
  const worldCenter = center.clone().multiplyScalar(scale);
  worldCenter.applyEuler(display.rotation).add(display.position);
  const ndc = worldCenter.clone().project(camera);
  const distance = Math.max(
    0.1,
    worldCenter
      .clone()
      .sub(camera.position)
      .dot(camera.getWorldDirection(new Vector3())),
  );
  const halfHeight = distance * Math.tan((camera.fov * Math.PI) / 360);
  const halfWidth = halfHeight * camera.aspect;
  const projectedRadius = Math.max(radius / halfWidth, radius / halfHeight);
  const factor = Math.min(1, VIEW_MARGIN / projectedRadius);
  const fitX = (radius * factor) / halfWidth;
  const fitY = (radius * factor) / halfHeight;
  const targetX = fitAxis(
    ndc.x < NARROW_VIEW_NDC_X ? NARROW_VIEW_TARGET_X : ndc.x,
    fitX,
  );
  const targetY = fitAxis(ndc.y, fitY);
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const worldOffset = right
    .multiplyScalar((targetX - ndc.x) * halfWidth)
    .addScaledVector(up, (targetY - ndc.y) * halfHeight);
  const localOffset = worldOffset
    .applyQuaternion(display.quaternion.clone().invert())
    .divideScalar(scale > 0 ? scale : 1);
  return { center, offset: localOffset, factor };
}

export function createWorkshopModel(
  room: Scene,
  canvas: HTMLCanvasElement,
  camera: Camera,
  position?: Vector3,
) {
  const benchMounted = position === undefined;
  const home =
    position ??
    benchSurface.clone().add(new Vector3(0, WORKSHOP_DISPLAY_LIFT, 0));
  const display = new Group();
  display.position.copy(home);
  display.rotation.set(0, -0.54, 0);
  room.add(display);
  const original = new Map<
    MeshBasicMaterial,
    { color: number; opacity: number }
  >();
  const transformOriginals = new Map<Object3D, Transform>();
  let detach: (() => void) | undefined;
  let currentSource: Scene | undefined;

  function show({
    source,
    pickables,
    canPick,
    onPick,
    attachPointer,
    scale = 1,
    yaw = -0.54,
  }: StudyModel) {
    clear();
    currentSource = source;
    display.position.copy(home);
    display.rotation.set(0, yaw, 0);
    const fit = frameBenchDisplay(display, source, camera, scale, benchMounted);
    display.scale.setScalar(scale);
    for (const part of [...source.children]) {
      display.add(part);
      if (fit) {
        transformOriginals.set(part, {
          position: part.position.clone(),
          scale: part.scale.clone(),
        });
        part.scale.multiplyScalar(fit.factor);
        part.position
          .multiplyScalar(fit.factor)
          .addScaledVector(fit.center, 1 - fit.factor)
          .add(fit.offset);
      }
    }
    for (const part of pickables) {
      if (part instanceof Mesh && part.material instanceof MeshBasicMaterial) {
        original.set(part.material, {
          color: part.material.color.getHex(),
          opacity: part.material.opacity,
        });
      }
    }
    if (attachPointer) {
      detach = attachPointer({
        element: canvas,
        camera,
        rotate(deltaX, deltaY) {
          display.rotation.y += deltaX * 0.008;
          display.rotation.x += deltaY * 0.008;
        },
      });
    } else {
      detach = attachScenePointer({
        element: canvas,
        camera,
        pickables,
        canPick: canPick && ((part) => canPick(part.userData.pickId)),
        onGesture(gesture) {
          if (gesture.kind === "tap") onPick(gesture.pickId);
          if (gesture.kind === "rotate") {
            display.rotation.y += gesture.deltaX * 0.008;
            display.rotation.x += gesture.deltaY * 0.008;
          }
        },
      });
    }
    return () => {
      if (currentSource === source) clear();
    };
  }

  function highlight(
    pickables: readonly Object3D[],
    selectedIds: readonly string[],
    colors?: Readonly<Record<string, number>>,
  ) {
    const selected = new Set(selectedIds);
    for (const part of pickables) {
      if (
        !(part instanceof Mesh) ||
        !(part.material instanceof MeshBasicMaterial)
      )
        continue;
      const baseline = original.get(part.material);
      if (!baseline) continue;
      const id = part.userData.pickId;
      const highlighted = selected.has(id);
      part.material.color.setHex(
        highlighted ? (colors?.[id] ?? 0xff7438) : baseline.color,
      );
      part.material.opacity = highlighted
        ? Math.max(0.7, baseline.opacity)
        : baseline.opacity;
    }
  }

  function clear() {
    detach?.();
    detach = undefined;
    for (const [part, transform] of transformOriginals) {
      part.position.copy(transform.position);
      part.scale.copy(transform.scale);
    }
    transformOriginals.clear();
    for (const child of [...display.children]) {
      display.remove(child);
      currentSource?.add(child);
    }
    currentSource = undefined;
    original.clear();
  }

  function anchorOverlay(element: HTMLElement) {
    const anchor = benchSurface.clone();
    anchor.y += 0.52;
    const point = new Vector3();
    let frame = 0;
    function position() {
      const parent = element.parentElement?.getBoundingClientRect();
      if (!parent) return;
      const bounds = canvas.getBoundingClientRect();
      camera.updateMatrixWorld();
      point.copy(anchor).project(camera);
      const x = bounds.left - parent.left + ((point.x + 1) * bounds.width) / 2;
      const y = bounds.top - parent.top + ((1 - point.y) * bounds.height) / 2;
      const halfWidth = Math.min(element.offsetWidth, parent.width) / 2;
      const halfHeight = Math.min(element.offsetHeight, parent.height) / 2;
      element.style.left = `${Math.max(halfWidth, Math.min(x, parent.width - halfWidth))}px`;
      element.style.top = `${Math.max(halfHeight, Math.min(y, parent.height - halfHeight))}px`;
    }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    });
    observer.observe(canvas);
    if (element.parentElement) observer.observe(element.parentElement);
    position();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }

  return { show, highlight, clear, anchorOverlay };
}
