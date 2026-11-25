import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera } from "three";
import { expect, it } from "vitest";
import {
  attachScenePointer,
  type ScenePointerGesture,
} from "../../src/scene/pointer";

class PointerSurface extends EventTarget {
  capturedId: number | null = null;

  setPointerCapture(id: number) {
    this.capturedId = id;
  }

  hasPointerCapture(id: number) {
    return this.capturedId === id;
  }

  releasePointerCapture() {
    this.capturedId = null;
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 100 };
  }

  send(type: string, clientX: number, clientY: number) {
    this.dispatchEvent(
      Object.assign(new Event(type), {
        pointerId: 1,
        button: 0,
        clientX,
        clientY,
      }),
    );
  }
}

function attachPointer() {
  const surface = new PointerSurface();
  const camera = new PerspectiveCamera(45, 1, 0.1, 10);
  camera.position.z = 4;
  camera.updateMatrixWorld();
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  mesh.userData.pickId = "face";
  const gestures: ScenePointerGesture[] = [];
  const detach = attachScenePointer({
    element: surface as unknown as HTMLElement,
    camera,
    pickables: [mesh],
    onGesture: (gesture) => gestures.push(gesture),
  });
  return { surface, gestures, detach };
}

it("reports incremental drag rotation before release, with no duplicate on release", () => {
  const { surface, gestures, detach } = attachPointer();
  surface.send("pointerdown", 50, 50);
  surface.send("pointermove", 53, 52);
  expect(gestures).toEqual([]);
  surface.send("pointermove", 62, 55);
  expect(gestures).toEqual([{ kind: "rotate", deltaX: 12, deltaY: 5 }]);
  surface.send("pointermove", 57, 54);
  expect(gestures).toEqual([
    { kind: "rotate", deltaX: 12, deltaY: 5 },
    { kind: "rotate", deltaX: -5, deltaY: -1 },
  ]);
  surface.send("pointerup", 57, 54);
  expect(gestures).toHaveLength(2);
  detach();
});

it("picks the model on a short tap", () => {
  const { surface, gestures, detach } = attachPointer();
  surface.send("pointerdown", 49, 50);
  surface.send("pointermove", 50, 50);
  surface.send("pointerup", 50, 50);
  expect(gestures).toEqual([{ kind: "tap", pickId: "face" }]);
  detach();
});
