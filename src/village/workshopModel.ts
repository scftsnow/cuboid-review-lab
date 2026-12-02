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

export function workshopModelHeight(display: Group, restingY: number): number {
  const bottom = new Box3().setFromObject(display, true).min.y;
  const lift = benchSurface.y + 0.04 - bottom;
  return Math.max(restingY, display.position.y + lift);
}

const NARROW_VIEW_NDC_X = -0.48;
const NARROW_VIEW_TARGET_X = -0.2;
const NARROW_VIEW_ASPECT_MAX = 1.35;
const VIEW_MARGIN = 0.82;

function fitAxis(value: number, fit: number): number {
  return Math.min(Math.max(value, -VIEW_MARGIN + fit), VIEW_MARGIN - fit);
}

function frameCanvas(
  display: Group,
  source: Scene,
  camera: Camera,
  scale: number,
  benchMounted: boolean,
  canvas: HTMLCanvasElement,
): string | null {
  if (!benchMounted || !(camera instanceof PerspectiveCamera)) return null;
  if (camera.aspect > NARROW_VIEW_ASPECT_MAX) return null;
  camera.updateMatrixWorld();
  source.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(source);
  const width = canvas.clientWidth || canvas.width;
  const height = canvas.clientHeight || canvas.height;
  if (bounds.isEmpty() || width <= 0 || height <= 0) return null;
  const center = bounds
    .getCenter(new Vector3())
    .multiplyScalar(scale)
    .applyEuler(display.rotation)
    .add(display.position);
  const radius =
    Math.max(bounds.getSize(new Vector3()).length() / 2, 0.001) * scale;
  const ndc = center.clone().project(camera);
  const distance = Math.max(
    0.1,
    center
      .clone()
      .sub(camera.position)
      .dot(camera.getWorldDirection(new Vector3())),
  );
  const halfHeight = distance * Math.tan((camera.fov * Math.PI) / 360);
  const halfWidth = halfHeight * camera.aspect;
  const projectedRadius = Math.max(radius / halfWidth, radius / halfHeight);
  const factor = Math.min(1, VIEW_MARGIN / projectedRadius);
  const targetX = fitAxis(
    ndc.x < NARROW_VIEW_NDC_X ? NARROW_VIEW_TARGET_X : ndc.x,
    (radius * factor) / halfWidth,
  );
  const targetY = fitAxis(ndc.y, (radius * factor) / halfHeight);
  const x = ((targetX - factor * ndc.x) * width) / 2;
  const y = ((factor * ndc.y - targetY) * height) / 2;
  return `translate(${x}px, ${y}px) scale(${factor})`;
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
  let canvasTransform: string | null = null,
    canvasOrigin: string | null = null;
  let detach: (() => void) | undefined, currentSource: Scene | undefined;
  let rotationOptions = { fixedCenter: false, allowed: true };

  function refreshBounds(force = false) {
    if (!benchMounted || !currentSource) return;
    if (rotationOptions.fixedCenter && !force) return;
    display.position.y = workshopModelHeight(display, home.y);
  }

  function rotate(deltaX: number, deltaY: number) {
    if (!rotationOptions.allowed) return;
    display.rotation.y += deltaX * 0.008;
    display.rotation.x += deltaY * 0.008;
    refreshBounds();
  }

  function show({
    source,
    pickables,
    canPick,
    onPick,
    attachPointer,
    scale = 1,
    yaw = -0.54,
    fixedRotationCenter: fixedCenter = false,
    allowRotation: canRotate = true,
  }: StudyModel) {
    clear();
    rotationOptions = { fixedCenter, allowed: canRotate };
    currentSource = source;
    display.position.copy(home);
    display.rotation.set(0, yaw, 0);
    display.scale.setScalar(scale);
    const fit = fixedCenter
      ? null
      : frameCanvas(display, source, camera, scale, benchMounted, canvas);
    if (fit) {
      canvasTransform = canvas.style.transform;
      canvasOrigin = canvas.style.transformOrigin;
      canvas.style.transformOrigin = "50% 50%";
      canvas.style.transform = fit;
    }
    for (const part of [...source.children]) display.add(part);
    refreshBounds(true);
    if (benchMounted && fixedCenter) {
      camera.updateMatrixWorld(true);
      const center = display.position.clone().project(camera).setY(0.27);
      display.position.copy(center.unproject(camera));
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
        rotate,
      });
    } else {
      detach = attachScenePointer({
        element: canvas,
        camera,
        pickables,
        canPick: canPick && ((part) => canPick(part.userData.pickId)),
        onGesture(gesture) {
          if (gesture.kind === "tap") onPick(gesture.pickId);
          if (gesture.kind === "rotate") rotate(gesture.deltaX, gesture.deltaY);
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
    if (canvasTransform !== null) canvas.style.transform = canvasTransform;
    if (canvasOrigin !== null) canvas.style.transformOrigin = canvasOrigin;
    canvasTransform = null;
    canvasOrigin = null;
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

  return { show, highlight, clear, anchorOverlay, refreshBounds };
}
