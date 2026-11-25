import * as THREE from "three";

export type ScenePointerGesture =
  | { kind: "tap"; pickId: string | null }
  // Deltas describe the movement since the last reported rotation.
  | { kind: "rotate"; deltaX: number; deltaY: number }
  | { kind: "cancel" };

export type AttachScenePointerOptions = {
  element: HTMLElement;
  camera: THREE.Camera;
  pickables: readonly THREE.Object3D[];
  canPick?: (object: THREE.Object3D) => boolean;
  onGesture(gesture: ScenePointerGesture): void;
  dragThresholdPx?: number;
};

function hasPickId(node: THREE.Object3D): boolean {
  return Object.prototype.hasOwnProperty.call(node.userData, "pickId");
}

export function attachScenePointer(
  options: AttachScenePointerOptions,
): () => void {
  const { element, camera, pickables, onGesture } = options;

  if (!element) {
    throw new TypeError("attachScenePointer requires an element");
  }
  if (!camera) {
    throw new TypeError("attachScenePointer requires a camera");
  }
  if (typeof onGesture !== "function") {
    throw new TypeError("attachScenePointer requires onGesture");
  }

  const pickableObjects = Array.isArray(pickables) ? [...pickables] : [];
  const threshold =
    typeof options.dragThresholdPx === "number" && options.dragThresholdPx >= 0
      ? options.dragThresholdPx
      : 8;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let activePointerId: number | null = null;
  let lastX = 0;
  let lastY = 0;
  let dragging = false;

  function pickAt(clientX: number, clientY: number): string | null {
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return null;
    }

    pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);

    const candidates = options.canPick
      ? pickableObjects.filter(options.canPick)
      : pickableObjects;
    for (const hit of raycaster.intersectObjects(candidates, true)) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        if (hasPickId(node)) {
          const pickId = node.userData.pickId;
          return typeof pickId === "string" && pickId.length > 0
            ? pickId
            : null;
        }
        node = node.parent;
      }
    }
    return null;
  }

  function onPointerDown(event: PointerEvent): void {
    if (activePointerId !== null || event.button !== 0) {
      return;
    }
    activePointerId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    element.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerId !== activePointerId) {
      return;
    }
    rotateTo(event);
  }

  function rotateTo(event: PointerEvent): void {
    const deltaX = event.clientX - lastX;
    const deltaY = event.clientY - lastY;
    if (!dragging && Math.hypot(deltaX, deltaY) <= threshold) return;
    if (deltaX === 0 && deltaY === 0) return;
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    onGesture({ kind: "rotate", deltaX, deltaY });
  }

  function finishPointer(): void {
    activePointerId = null;
    dragging = false;
  }

  function onPointerUp(event: PointerEvent): void {
    if (event.pointerId !== activePointerId) {
      return;
    }
    rotateTo(event);
    const wasDragging = dragging;
    finishPointer();

    if (!wasDragging) {
      onGesture({ kind: "tap", pickId: pickAt(event.clientX, event.clientY) });
    }
  }

  function onPointerCancel(event: PointerEvent): void {
    if (event.pointerId !== activePointerId) {
      return;
    }
    finishPointer();
    onGesture({ kind: "cancel" });
  }

  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", onPointerCancel);
  element.addEventListener("lostpointercapture", onPointerCancel);

  return () => {
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", onPointerCancel);
    element.removeEventListener("lostpointercapture", onPointerCancel);
    if (
      activePointerId !== null &&
      element.hasPointerCapture(activePointerId)
    ) {
      element.releasePointerCapture(activePointerId);
    }
  };
}
