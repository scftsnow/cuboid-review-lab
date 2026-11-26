import {
  Group,
  Mesh,
  MeshBasicMaterial,
  type Camera,
  type Object3D,
  type Scene,
} from "three";
import { attachScenePointer } from "../scene/pointer";
import { benchSurface } from "./workshopRoom";

export type StudyModel = {
  source: Scene;
  pickables: readonly Object3D[];
  canPick?: (id: string) => boolean;
  onPick: (id: string | null) => void;
  attachPointer?: (surface: {
    element: HTMLCanvasElement;
    camera: Camera;
    rotate: (deltaX: number, deltaY: number) => void;
  }) => () => void;
};

export function createWorkshopModel(
  room: Scene,
  canvas: HTMLCanvasElement,
  camera: Camera,
) {
  const display = new Group();
  display.position.copy(benchSurface);
  display.position.y += 0.91;
  display.rotation.set(0, -0.54, 0);
  room.add(display);
  const original = new Map<
    MeshBasicMaterial,
    { color: number; opacity: number }
  >();
  let detach: (() => void) | undefined;

  function show({
    source,
    pickables,
    canPick,
    onPick,
    attachPointer,
  }: StudyModel) {
    clear();
    display.rotation.set(0, -0.54, 0);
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
    return clear;
  }

  function highlight(
    pickables: readonly Object3D[],
    selectedIds: readonly string[],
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
      const highlighted = selected.has(part.userData.pickId);
      part.material.color.setHex(highlighted ? 0xff7438 : baseline.color);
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
    }
    original.clear();
  }

  return { show, highlight, clear };
}
