import { useEffect, useId, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import {
  WORKSHOP_FACES,
  type WorkshopFace,
  type WorkshopFaces,
} from "../progress/workshopParts";
import {
  DEFAULT_WORKSHOP_FACE_COLOR,
  drawWorkshopFace,
} from "./workshopFacePainting";

const FACE_LABELS: Record<WorkshopFace, string> = {
  right: "오른쪽",
  left: "왼쪽",
  top: "위",
  bottom: "아래",
  front: "앞",
  back: "뒤",
};

const DEFAULT_PEN_COLOR = "#263238";
const CANVAS_WIDTH = 320;
const CANVAS_HEIGHT = 240;

type Point = { x: number; y: number };
type Draft = { pointerId: number; color: string; points: Point[] };

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function pointFromEvent(event: ReactPointerEvent<HTMLCanvasElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: clamp01((event.clientX - rect.left) / rect.width),
    y: clamp01((event.clientY - rect.top) / rect.height),
  };
}

function isSamePoint(first: Point, second: Point): boolean {
  return first.x === second.x && first.y === second.y;
}

export function WorkshopFaceEditor({
  value,
  onChange,
}: {
  value: WorkshopFaces;
  onChange: (next: WorkshopFaces) => void;
}) {
  const [selectedFace, setSelectedFace] = useState<WorkshopFace>("front");
  const [penColor, setPenColor] = useState(DEFAULT_PEN_COLOR);
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [draftColor, setDraftColor] = useState(DEFAULT_PEN_COLOR);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draftRef = useRef<Draft | null>(null);
  const faceColorId = useId();
  const penColorId = useId();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const design = value[selectedFace];
    const strokes = [...(design?.strokes ?? [])];
    if (draftPoints.length > 0) {
      strokes.push({ color: draftColor, points: draftPoints });
    }
    drawWorkshopFace(canvas, {
      color: design?.color ?? DEFAULT_WORKSHOP_FACE_COLOR,
      strokes,
    });
  }, [value, selectedFace, draftPoints, draftColor]);

  function selectFace(face: WorkshopFace): void {
    draftRef.current = null;
    setDraftPoints([]);
    setSelectedFace(face);
  }

  function changeFaceColor(color: string): void {
    const design = value[selectedFace];
    onChange({
      ...value,
      [selectedFace]: { color, strokes: design?.strokes ?? [] },
    });
  }

  function handlePointerDown(
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): void {
    event.preventDefault();
    const point = pointFromEvent(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    draftRef.current = {
      pointerId: event.pointerId,
      color: penColor,
      points: [point],
    };
    setDraftColor(penColor);
    setDraftPoints([point]);
  }

  function handlePointerMove(
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): void {
    const draft = draftRef.current;
    if (!draft || draft.pointerId !== event.pointerId) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    const last = draft.points[draft.points.length - 1];
    if (last && isSamePoint(last, point)) return;
    draft.points.push(point);
    setDraftPoints([...draft.points]);
  }

  function finishDraft(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const draft = draftRef.current;
    if (!draft || draft.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const points = draft.points;
    draftRef.current = null;
    setDraftPoints([]);
    const design = value[selectedFace];
    onChange({
      ...value,
      [selectedFace]: {
        color: design?.color ?? DEFAULT_WORKSHOP_FACE_COLOR,
        strokes: [...(design?.strokes ?? []), { color: draft.color, points }],
      },
    });
  }

  function cancelDraft(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const draft = draftRef.current;
    if (!draft || draft.pointerId !== event.pointerId) return;
    draftRef.current = null;
    setDraftPoints([]);
  }

  function undoLastStroke(): void {
    const design = value[selectedFace];
    const strokes = design?.strokes ?? [];
    if (strokes.length === 0) return;
    onChange({
      ...value,
      [selectedFace]: {
        color: design?.color ?? DEFAULT_WORKSHOP_FACE_COLOR,
        strokes: strokes.slice(0, -1),
      },
    });
  }

  function clearFace(): void {
    onChange({
      ...value,
      [selectedFace]: {
        color: DEFAULT_WORKSHOP_FACE_COLOR,
        strokes: [],
      },
    });
  }

  return (
    <section aria-label="면 편집기">
      <div role="group" aria-label="편집할 면">
        {WORKSHOP_FACES.map((face) => (
          <button
            key={face}
            type="button"
            aria-pressed={selectedFace === face}
            onClick={() => selectFace(face)}
          >
            {FACE_LABELS[face]}
          </button>
        ))}
      </div>
      <p>선택한 면: {FACE_LABELS[selectedFace]}</p>
      <div>
        <label htmlFor={faceColorId}>면 색</label>
        <input
          id={faceColorId}
          type="color"
          value={value[selectedFace]?.color ?? DEFAULT_WORKSHOP_FACE_COLOR}
          onChange={(event) => changeFaceColor(event.target.value)}
        />
        <label htmlFor={penColorId}>펜 색</label>
        <input
          id={penColorId}
          type="color"
          value={penColor}
          onChange={(event) => setPenColor(event.target.value)}
        />
      </div>
      <canvas
        ref={canvasRef}
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        aria-label="면에 그리기"
        style={{ touchAction: "none", width: "100%", height: "auto" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDraft}
        onPointerCancel={cancelDraft}
      />
      <div>
        <button type="button" onClick={undoLastStroke}>
          선 하나 되돌리기
        </button>
        <button type="button" onClick={clearFace}>
          면 지우기
        </button>
      </div>
    </section>
  );
}
