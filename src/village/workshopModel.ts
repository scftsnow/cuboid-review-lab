import {
  Group,
  Mesh,
  MeshBasicMaterial,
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

export function createWorkshopModel(
  room: Scene,
  canvas: HTMLCanvasElement,
  camera: Camera,
  position = benchSurface.clone().add(new Vector3(0, WORKSHOP_DISPLAY_LIFT, 0)),
) {
  const display = new Group();
  display.position.copy(position);
  display.rotation.set(0, -0.54, 0);
  room.add(display);
  const original = new Map<
    MeshBasicMaterial,
    { color: number; opacity: number }
  >();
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
    display.rotation.set(0, yaw, 0);
    display.scale.setScalar(scale);
    for (const part of [...source.children]) display.add(part);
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
