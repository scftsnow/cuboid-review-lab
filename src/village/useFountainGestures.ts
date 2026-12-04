import { useRef, useState } from "react";
import type { PlacementFailureCode } from "../geometry/assemblyPlacement";
import type { WorkshopFace, WorkshopStroke } from "../progress/workshopParts";
import type { FountainBox } from "./fountainDraftStorage";
import {
  boxAfterResize,
  boxAtDrop,
  boxResizeDimension,
  chooseFountainResizeAxis,
  decorateFountainBox,
  previewFountainBox,
  replaceFountainBox,
} from "./fountainEditActions";
import type {
  FountainHit,
  FountainPointer,
  FountainPreview,
  FountainResizeAxis,
  FountainTool,
} from "./fountainInteraction";

type Gesture =
  | {
      kind: "place" | "move";
      box: FountainBox;
      offset: { x: number; z: number };
    }
  | {
      kind: "resize";
      box: FountainBox;
      resize: NonNullable<FountainHit["resize"]>;
      axis: FountainResizeAxis | null;
    }
  | {
      kind: "draw" | "paint";
      box: FountainBox;
      face: WorkshopFace;
      points: WorkshopStroke["points"][number][];
      width: number;
    };

export const PLACEMENT_MESSAGES: Record<PlacementFailureCode, string> = {
  INVALID_INPUT: "놓을 수 없는 위치예요.",
  OUT_OF_BOUNDS: "바닥과 격자 안에 놓아 주세요.",
  OVERLAP: "박스가 서로 겹치지 않게 놓아 주세요.",
  NO_CONTACT: "바닥, 또는 이미 놓인 박스에 닿게 놓아 주세요.",
};

export function useFountainGestures({
  placements,
  pending,
  tool,
  color,
  strokeWidth,
  isRegistering,
  commit,
  select,
  placed,
  setMessage,
}: {
  placements: readonly FountainBox[];
  pending: FountainPreview | null;
  tool: FountainTool;
  color: string;
  strokeWidth: number;
  isRegistering: boolean;
  commit: (placements: readonly FountainBox[]) => void;
  select: (id: string) => void;
  placed: (id: string) => void;
  setMessage: (message: string) => void;
}) {
  const active = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<FountainPreview | null>(null);
  const [drawing, setDrawing] = useState<FountainBox | null>(null);

  function start(hit: FountainHit | null) {
    if (pending) {
      active.current = {
        kind: "place",
        box: pending.box,
        offset: { x: 0, z: 0 },
      };
      return;
    }
    const box = placements.find(
      ({ placementId }) => placementId === hit?.placementId,
    );
    if (!box || !hit) return;
    select(box.placementId);
    if (tool === "move") {
      const cell = hit.drop?.origin;
      active.current = hit.resize
        ? { kind: "resize", box, resize: hit.resize, axis: null }
        : {
            kind: "move",
            box,
            offset: {
              x: Math.max(0, (cell?.x ?? box.origin.x) - box.origin.x),
              z: Math.max(0, (cell?.z ?? box.origin.z) - box.origin.z),
            },
          };
    } else if (hit.face && hit.point) {
      active.current = {
        kind: tool,
        box,
        face: hit.face,
        points: [hit.point],
        width: strokeWidth,
      };
    }
  }

  function applyColor(
    operation: Extract<Gesture, { kind: "draw" | "paint" }>,
    event: FountainPointer,
  ) {
    const end = event.phase === "end";
    const point = event.hit?.point;
    const last = operation.points.at(-1)!;
    if (
      operation.kind === "draw" &&
      point &&
      event.hit?.placementId === operation.box.placementId &&
      event.hit.face === operation.face &&
      Math.hypot(last.x - point.x, last.y - point.y) > 0.004
    )
      operation.points.push(point);
    const changed = decorateFountainBox(
      operation.box,
      operation.face,
      operation.kind === "paint"
        ? { color }
        : {
            stroke: {
              color,
              points: [...operation.points],
              width: operation.width,
            },
          },
    );
    if (end) {
      commit(replaceFountainBox(placements, changed));
      setDrawing(null);
    } else if (operation.kind === "draw") setDrawing(changed);
  }

  function applyPosition(
    operation: Exclude<Gesture, { kind: "draw" | "paint" }>,
    event: FountainPointer,
  ) {
    const end = event.phase === "end";
    if (!event.dragged && operation.kind !== "place") {
      if (end) setPreview(null);
      return;
    }
    const { dx, dy } = event;
    if (operation.kind === "resize") {
      operation.axis ??= chooseFountainResizeAxis(
        operation.resize.axes,
        dx,
        dy,
      );
    }
    const axis = operation.kind === "resize" ? operation.axis : null;
    const box =
      operation.kind === "resize"
        ? axis && boxAfterResize(operation.box, operation.resize, axis, dx, dy)
        : event.hit?.drop
          ? boxAtDrop(operation.box, event.hit.drop, operation.offset)
          : null;
    if (!box || (operation.kind === "resize" && box === operation.box)) {
      setPreview(null);
      return;
    }
    const next = previewFountainBox(placements, box);
    if (!end) {
      setPreview(
        axis ? { ...next, dimension: boxResizeDimension(box, axis) } : next,
      );
      return;
    }
    setPreview(null);
    if (next.failure) {
      setMessage(PLACEMENT_MESSAGES[next.failure]);
      return;
    }
    commit(replaceFountainBox(placements, box));
    placed(box.placementId);
  }

  function gesture(event: FountainPointer) {
    if (isRegistering) return;
    if (event.phase === "start") {
      start(event.hit);
      return;
    }
    const operation = active.current;
    if (!operation) return;
    if (event.phase === "end" || event.phase === "cancel")
      active.current = null;
    if (event.phase === "cancel") {
      setDrawing(null);
      setPreview(null);
      return;
    }
    if ("face" in operation) applyColor(operation, event);
    else applyPosition(operation, event);
  }

  function clear() {
    active.current = null;
    setDrawing(null);
    setPreview(null);
  }

  return { gesture, preview, drawing, clear };
}
