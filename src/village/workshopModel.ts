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
  onPick: (id: string | null) => void;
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
  let original = new Map<MeshBasicMaterial, number>();
  let detach: (() => void) | undefined;

  function show({ source, pickables, onPick }: StudyModel) {
    clear();
    display.rotation.set(0, -0.54, 0);
    for (const part of [...source.children]) display.add(part);
    for (const part of pickables) {
      if (part instanceof Mesh && part.material instanceof MeshBasicMaterial) {
        original.set(part.material, part.material.color.getHex());
      }
    }
    detach = attachScenePointer({
      element: canvas,
      camera,
      pickables,
      onGesture(gesture) {
        if (gesture.kind === "tap") onPick(gesture.pickId);
        if (gesture.kind === "rotate") {
          display.rotation.y += gesture.deltaX * 0.008;
          display.rotation.x += gesture.deltaY * 0.008;
        }
      },
    });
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
      const color = original.get(part.material);
      if (color !== undefined)
        part.material.color.setHex(
          selected.has(part.userData.pickId) ? 0xffdd49 : color,
        );
    }
  }

  function clear() {
    detach?.();
    detach = undefined;
    for (const child of [...display.children]) {
      display.remove(child);
    }
    original = new Map();
  }

  return { show, highlight, clear };
}
