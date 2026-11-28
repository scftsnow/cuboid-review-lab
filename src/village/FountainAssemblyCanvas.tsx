import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  createFountainAssemblyScene,
  FOUNTAIN_SCENE_IDS,
  type FountainAssemblySceneHandle,
  type FountainAssemblyView,
  type FountainCellIntent,
  type FountainGhostStateWrapper,
  type FountainWorkDetail,
} from "./fountainAssemblyScene";

export type {
  FountainCellIntent,
  FountainGhostStateWrapper,
  FountainWorkDetail,
} from "./fountainAssemblyScene";

export type FountainCanvasMode = "assembly" | "hall";
export type FountainPlacement = FountainAssemblyView["placements"][number];

export type FountainCanvasFailure = {
  code: "WEBGL_INIT_FAILED";
  sceneId: (typeof FOUNTAIN_SCENE_IDS)[FountainCanvasMode];
  messageKo: string;
};

export const FOUNTAIN_CANVAS_SCENE_IDS = FOUNTAIN_SCENE_IDS;

export type FountainCanvasProps = {
  mode: FountainCanvasMode;
  parts?: FountainAssemblyView["parts"];
  placements?: FountainAssemblyView["placements"];
  ghost?: FountainGhostStateWrapper | null;
  currentWork?: FountainWorkDetail | null;
  onCellIntent?: (intent: FountainCellIntent) => void;
  onHoverCellIntent?: (intent: FountainCellIntent) => void;
  className?: string;
};

const EMPTY_PARTS: FountainAssemblyView["parts"] = [];
const EMPTY_PLACEMENTS: FountainAssemblyView["placements"] = [];

export function FountainAssemblyCanvas(
  props: FountainCanvasProps,
): ReactElement {
  const {
    mode,
    parts = EMPTY_PARTS,
    placements = EMPTY_PLACEMENTS,
    ghost = null,
    currentWork = null,
    onCellIntent,
    onHoverCellIntent,
    className,
  } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCellIntentRef = useRef(onCellIntent);
  const onHoverCellIntentRef = useRef(onHoverCellIntent);
  const handleRef = useRef<FountainAssemblySceneHandle | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [failure, setFailure] = useState<FountainCanvasFailure | null>(null);
  const [ready, setReady] = useState(false);
  const sceneId = FOUNTAIN_CANVAS_SCENE_IDS[mode];

  useEffect(() => {
    onCellIntentRef.current = onCellIntent;
  }, [onCellIntent]);

  useEffect(() => {
    onHoverCellIntentRef.current = onHoverCellIntent;
  }, [onHoverCellIntent]);

  useEffect(() => {
    setFailure(null);
    setReady(false);
    handleRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let failed = false;
    let handle: FountainAssemblySceneHandle | null = null;

    const callbacks = {
      onCellIntent: (intent: FountainCellIntent) => {
        if (!cancelled) onCellIntentRef.current?.(intent);
      },
      onHoverCellIntent: (intent: FountainCellIntent) => {
        if (!cancelled) onHoverCellIntentRef.current?.(intent);
      },
      onFailure: () => {
        if (cancelled || failed) return;
        failed = true;
        setFailure({
          code: "WEBGL_INIT_FAILED",
          sceneId,
          messageKo:
            sceneId +
            " 장면을 열 수 없습니다. 브라우저의 3D 기능을 확인한 뒤 다시 열어 주세요.",
        });
        setReady(false);
        handle?.dispose();
        handle = null;
        handleRef.current = null;
      },
    };

    void createFountainAssemblyScene(canvas, callbacks).then((next) => {
      if (cancelled || failed) {
        next.dispose();
        return;
      }
      handle = next;
      handleRef.current = next;
      setReady(true);
    });

    return () => {
      cancelled = true;
      handle?.dispose();
      handle = null;
      handleRef.current = null;
    };
  }, [mode, retryToken, sceneId]);

  useEffect(() => {
    const handle = handleRef.current;
    if (!handle || !ready) return;
    if (mode === "assembly") {
      handle.setAssemblyView({ parts, placements, ghost });
      return;
    }
    handle.showHallWork(currentWork);
  }, [ready, mode, parts, placements, ghost, currentWork]);

  const isEmpty =
    mode === "hall"
      ? currentWork === null
      : parts.length === 0 && placements.length === 0;
  const state = failure
    ? "error"
    : !ready
      ? "loading"
      : isEmpty
        ? "empty"
        : "ready";
  const ghostValidity =
    mode === "assembly" && ghost
      ? ghost.result.ok
        ? "valid"
        : "invalid"
      : null;

  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 240,
      }}
    >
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
        style={{
          position: "absolute",
          inset: 0,
          display: "block",
          width: "100%",
          height: "100%",
          touchAction: "none",
        }}
      />
      {ghostValidity ? (
        <div
          data-testid="fountain-ghost"
          data-valid={ghostValidity}
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            width: 20,
            height: 20,
            borderRadius: 4,
            pointerEvents: "none",
            background:
              ghostValidity === "valid"
                ? "rgba(80 180 140 / 0.65)"
                : "rgba(220 80 80 / 0.65)",
          }}
        />
      ) : null}
      {failure ? (
        <div
          role="alert"
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeContent: "center",
            gap: 8,
            padding: 16,
            background: "rgba(255 255 255 / 0.92)",
            textAlign: "center",
          }}
        >
          <strong>{failure.code}</strong>
          <p>{failure.messageKo}</p>
          <p>화면 ID: {failure.sceneId}</p>
          <button
            type="button"
            onClick={() => setRetryToken((value) => value + 1)}
          >
            다시 열기
          </button>
        </div>
      ) : null}
    </div>
  );
}
