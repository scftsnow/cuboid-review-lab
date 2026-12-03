import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ClassroomWorkDetail } from "../classroom/classroomWorkContract";
import {
  createFountainAssemblyScene,
  FOUNTAIN_SCENE_IDS,
  type FountainAssemblySceneHandle,
  type FountainCanvasMode,
} from "./fountainAssemblyScene";
import type { FountainBuildView, FountainPointer } from "./fountainInteraction";

import { createFountainPinch } from "./fountainPinch";

const DIMENSION_LABELS = {
  width: "가로",
  height: "높이",
  depth: "세로",
} as const;

type Gesture = {
  id: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  placementId?: string;
  orbit: boolean;
};

export function FountainAssemblyCanvas({
  mode,
  build,
  currentWork = null,
  zoom = 0,
  pending,
  onGesture,
}: {
  mode: FountainCanvasMode;
  build?: FountainBuildView;
  currentWork?: ClassroomWorkDetail | null;
  zoom?: number;
  pending?: boolean;
  onGesture?: (event: FountainPointer) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<FountainAssemblySceneHandle | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pinch = useRef(createFountainPinch());
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const sceneId = FOUNTAIN_SCENE_IDS[mode];

  useEffect(() => {
    setFailed(false);
    setReady(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const touchGesture = pinch.current;
    const handle = createFountainAssemblyScene(canvas, mode, () => {
      setFailed(true);
      setReady(false);
    });
    handleRef.current = handle;
    setReady(!!handle);
    return () => {
      handle?.dispose();
      handleRef.current = null;
      gesture.current = null;
      touchGesture.reset();
    };
  }, [mode, retry]);

  useEffect(() => {
    if (build) handleRef.current?.setAssemblyView(build);
  }, [ready, build]);

  useEffect(() => {
    if (mode === "hall") handleRef.current?.showHallWork(currentWork);
  }, [ready, mode, currentWork]);

  useEffect(() => {
    if (mode === "hall") handleRef.current?.zoomHall(zoom);
  }, [ready, mode, zoom]);

  function start(event: PointerEvent<HTMLCanvasElement>) {
    const handle = handleRef.current;
    if (!handle || event.button !== 0) return;
    const { clientX: x, clientY: y, pointerId: id } = event;
    if (
      mode === "assembly" &&
      event.pointerType === "touch" &&
      pinch.current.start(id, { x, y })
    ) {
      if (gesture.current && !gesture.current.orbit)
        onGesture?.({
          phase: "cancel",
          hit: null,
          dx: 0,
          dy: 0,
          dragged: false,
        });
      gesture.current = null;
      event.currentTarget.setPointerCapture(id);
      return;
    }
    if (gesture.current) return;
    const hit = handle.hit(x, y);
    const orbit =
      mode === "hall" ||
      (!pending && !hit?.placementId && build?.tool === "move");
    event.currentTarget.setPointerCapture(id);
    gesture.current = {
      id,
      x,
      y,
      lastX: x,
      lastY: y,
      placementId: pending ? undefined : hit?.placementId,
      orbit,
    };
    if (!orbit)
      onGesture?.({ phase: "start", hit, dx: 0, dy: 0, dragged: false });
  }

  function update(
    event: PointerEvent<HTMLCanvasElement>,
    phase: Exclude<FountainPointer["phase"], "start">,
  ) {
    const handle = handleRef.current;
    if (!handle) return;
    const { clientX: x, clientY: y, pointerId: id } = event;
    const scale =
      mode === "assembly" && event.pointerType === "touch"
        ? pinch.current.update(id, phase, { x, y })
        : undefined;
    if (scale !== undefined) {
      handle.zoomAssembly(scale);
      if (phase !== "move" && event.currentTarget.hasPointerCapture(id))
        event.currentTarget.releasePointerCapture(id);
      return;
    }
    const active = gesture.current;
    if (!active || active.id !== id) return;
    const dx = x - active.x;
    const dy = y - active.y;
    const dragged = Math.hypot(dx, dy) >= 5;
    if (phase !== "move") {
      gesture.current = null;
      if (event.currentTarget.hasPointerCapture(active.id))
        event.currentTarget.releasePointerCapture(active.id);
    }
    if (active.orbit) {
      if (dragged && phase === "move")
        handle.rotate(x - active.lastX, y - active.lastY);
    } else {
      const ignore =
        dragged && build?.tool === "move" ? active.placementId : undefined;
      onGesture?.({
        phase,
        hit: phase === "cancel" ? null : handle.hit(x, y, ignore),
        dx,
        dy,
        dragged,
      });
    }
    active.lastX = x;
    active.lastY = y;
  }

  const empty =
    mode === "hall" ? !currentWork : !build?.placements.length && !pending;
  const state = failed
    ? "error"
    : !ready
      ? "loading"
      : empty
        ? "empty"
        : "ready";
  return (
    <div className="fountain-canvas-wrap">
      <canvas
        ref={canvasRef}
        data-testid="fountain-canvas"
        data-mode={mode}
        data-scene-id={sceneId}
        data-state={state}
        role="img"
        aria-label={
          mode === "assembly"
            ? "분수대 박스 조립 화면"
            : "분수대 학급 작품 전시 화면"
        }
        onPointerDown={start}
        onPointerMove={(event) => update(event, "move")}
        onPointerUp={(event) => update(event, "end")}
        onPointerCancel={(event) => update(event, "cancel")}
        onLostPointerCapture={(event) => update(event, "cancel")}
      />
      {build?.preview && (
        <span
          className="fountain-preview-status"
          data-testid="fountain-ghost"
          data-valid={build.preview.failure ? "invalid" : "valid"}
          aria-hidden="true"
        >
          {build.preview.dimension &&
            `${DIMENSION_LABELS[build.preview.dimension]} ${build.preview.box.size[build.preview.dimension]}`}
        </span>
      )}
      {failed && (
        <div className="fountain-canvas-error" role="alert">
          <strong>WEBGL_INIT_FAILED</strong>
          <p>{sceneId} 장면을 다시 열어 주세요.</p>
          <button type="button" onClick={() => setRetry((count) => count + 1)}>
            다시 열기
          </button>
        </div>
      )}
    </div>
  );
}
