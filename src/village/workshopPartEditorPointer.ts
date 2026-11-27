import { Raycaster, Vector2, type Camera, type Mesh } from "three";
import {
  WORKSHOP_FACES,
  type WorkshopFace,
  type WorkshopFaceDesign,
  type WorkshopFaces,
} from "../progress/workshopParts";
import { DEFAULT_WORKSHOP_FACE_COLOR } from "./workshopFacePainting";

export type PartEditMode = "rotate" | "draw" | "fill";

type EditorPoint = { x: number; y: number };
type EditorSnapshot = {
  mode: PartEditMode;
  color: string;
  faces: WorkshopFaces;
};
type Gesture =
  | { kind: "rotate"; pointerId: number; lastX: number; lastY: number }
  | {
      kind: "draw";
      pointerId: number;
      face: WorkshopFace;
      color: string;
      base: WorkshopFaces;
      points: EditorPoint[];
    }
  | {
      kind: "fill";
      pointerId: number;
      face: WorkshopFace;
      color: string;
      base: WorkshopFaces;
    };

function clamp(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function designOf(
  faces: WorkshopFaces,
  face: WorkshopFace,
): WorkshopFaceDesign {
  return faces[face] ?? { color: DEFAULT_WORKSHOP_FACE_COLOR, strokes: [] };
}

function withFill(
  faces: WorkshopFaces,
  face: WorkshopFace,
  color: string,
): WorkshopFaces {
  const design = designOf(faces, face);
  return {
    ...faces,
    [face]: { color, strokes: [...design.strokes] },
  };
}

function withStroke(
  faces: WorkshopFaces,
  face: WorkshopFace,
  color: string,
  points: readonly EditorPoint[],
): WorkshopFaces {
  const design = designOf(faces, face);
  return {
    ...faces,
    [face]: {
      color: design.color,
      strokes: [
        ...design.strokes,
        { color, points: points.map((point) => ({ ...point })) },
      ],
    },
  };
}

export function attachWorkshopPartEditorPointer({
  element,
  camera,
  rotate,
  mesh,
  read,
  onPreview,
  onCommit,
}: {
  element: HTMLCanvasElement;
  camera: Camera;
  rotate: (deltaX: number, deltaY: number) => void;
  mesh: Mesh;
  read: () => EditorSnapshot;
  onPreview: (faces: WorkshopFaces) => void;
  onCommit: (faces: WorkshopFaces) => void;
}): () => void {
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let gesture: Gesture | undefined;
  let detached = false;

  function hitTest(event: PointerEvent): {
    face: WorkshopFace;
    point: EditorPoint;
  } | null {
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObject(mesh, false)[0];
    const materialIndex = hit?.face?.materialIndex;
    if (!hit?.uv || materialIndex === undefined) return null;
    const face = WORKSHOP_FACES[materialIndex];
    if (!face) return null;
    return {
      face,
      point: { x: clamp(hit.uv.x), y: clamp(1 - hit.uv.y) },
    };
  }

  function release(pointerId: number): void {
    if (element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  }

  function cancelGesture(): void {
    if (!gesture) return;
    const current = gesture;
    gesture = undefined;
    if (current.kind !== "rotate") onPreview(current.base);
    release(current.pointerId);
  }

  function onPointerDown(event: PointerEvent): void {
    if (detached || gesture || event.button !== 0) return;
    event.preventDefault();
    const { mode, color, faces } = read();

    if (mode === "rotate") {
      gesture = {
        kind: "rotate",
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      };
      element.setPointerCapture(event.pointerId);
      return;
    }

    const hit = hitTest(event);
    if (!hit) return;
    if (mode === "draw") {
      const points = [hit.point];
      gesture = {
        kind: "draw",
        pointerId: event.pointerId,
        face: hit.face,
        color,
        base: faces,
        points,
      };
      onPreview(withStroke(faces, hit.face, color, points));
    } else {
      gesture = {
        kind: "fill",
        pointerId: event.pointerId,
        face: hit.face,
        color,
        base: faces,
      };
      onPreview(withFill(faces, hit.face, color));
    }
    element.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (gesture.kind === "rotate") {
      rotate(event.clientX - gesture.lastX, event.clientY - gesture.lastY);
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      return;
    }
    if (gesture.kind !== "draw") return;
    if (!appendPoint(gesture, event)) return;
    onPreview(
      withStroke(gesture.base, gesture.face, gesture.color, gesture.points),
    );
  }

  function appendPoint(
    stroke: Extract<Gesture, { kind: "draw" }>,
    event: PointerEvent,
  ) {
    const hit = hitTest(event);
    if (!hit || hit.face !== stroke.face) return false;
    const last = stroke.points[stroke.points.length - 1];
    if (last?.x === hit.point.x && last.y === hit.point.y) return false;
    stroke.points.push(hit.point);
    return true;
  }

  function onPointerUp(event: PointerEvent): void {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    const current = gesture;
    gesture = undefined;
    release(current.pointerId);
    if (current.kind === "rotate") return;
    if (current.kind === "draw") {
      appendPoint(current, event);
      onCommit(
        withStroke(current.base, current.face, current.color, current.points),
      );
      return;
    }
    const hit = hitTest(event);
    if (hit?.face === current.face) {
      onCommit(withFill(current.base, current.face, current.color));
    } else {
      onPreview(current.base);
    }
  }

  function onLostPointerCapture(event: PointerEvent): void {
    if (gesture?.pointerId === event.pointerId) cancelGesture();
  }

  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", cancelGesture);
  element.addEventListener("lostpointercapture", onLostPointerCapture);

  return () => {
    if (detached) return;
    detached = true;
    cancelGesture();
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", cancelGesture);
    element.removeEventListener("lostpointercapture", onLostPointerCapture);
  };
}
