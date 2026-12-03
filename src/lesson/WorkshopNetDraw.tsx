import { useMemo, useRef, useState, type PointerEvent } from "react";
import { rectOf, type Point2 } from "../geometry/netLayoutGeometry";
import { renderLessonVisual } from "./lessonVisual";
import { NetLinework } from "./NetLinework";
import {
  attachmentGuides,
  completeWorkshopDrawing,
  drawingBounds,
  type DrawingStroke,
  type DrawingStyle,
  type FoldableDrawing,
} from "./workshopNetDrawing";
import { WorkshopNetDrawTools } from "./WorkshopNetDrawTools";
import type { WorkshopDrawingCase } from "./workshopNetDrawingCases";
import "./workshopNetDraw.css";

type Props = WorkshopDrawingCase & {
  visualTarget?: HTMLElement | null;
  toolTarget?: HTMLElement | null;
  onCheck: (result: FoldableDrawing) => void;
  hidden: boolean;
};

export function WorkshopNetDraw({
  layout,
  missingFaces,
  visualTarget,
  toolTarget,
  onCheck,
  hidden,
}: Props) {
  const [tool, setTool] = useState<DrawingStyle>("solid");
  const [strokes, setStrokes] = useState<readonly DrawingStroke[]>([]);
  const [preview, setPreview] = useState<DrawingStroke | null>(null);
  const [message, setMessage] = useState("");
  const [anchor, setAnchor] = useState<Point2 | null>(null);
  const pointer = useRef<{ id: number; from: Point2 } | null>(null);
  const patternId = "workshop-drawing-grid-" + layout.kind;
  const bounds = drawingBounds();
  const guides = useMemo(
    () => attachmentGuides(layout, missingFaces),
    [layout, missingFaces],
  );

  function pointOf(event: PointerEvent<SVGSVGElement>): Point2 | null {
    const transform = event.currentTarget.getScreenCTM();
    if (!transform) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      transform.inverse(),
    );
    return {
      x: Math.min(bounds.right, Math.max(bounds.left, Math.round(point.x))),
      y: Math.min(bounds.bottom, Math.max(bounds.top, Math.round(point.y))),
    };
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current || event.button !== 0) return;
    const from = anchor ?? pointOf(event);
    if (!from) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, from };
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const active = pointer.current;
    if (active?.id !== event.pointerId) return;
    const point = pointOf(event);
    const to = point && align(active.from, point);
    if (to) setPreview({ from: active.from, to, style: tool });
  }

  function cancel() {
    pointer.current = null;
    setPreview(null);
  }

  function finish(event: PointerEvent<SVGSVGElement>) {
    const active = pointer.current;
    if (active?.id !== event.pointerId) return;
    const from = active.from;
    const point = pointOf(event);
    const to = point && align(from, point);
    cancel();
    if (!to) return;
    if (from.x === to.x && from.y === to.y) {
      setAnchor(anchor ? null : from);
      setMessage(anchor ? "" : "첫 점을 골랐어요. 이어질 점을 눌러 주세요.");
      return;
    }
    setStrokes((current) => [...current, { from, to, style: tool }]);
    setAnchor(null);
    setMessage("");
  }

  function confirm() {
    const result = completeWorkshopDrawing(layout, missingFaces, strokes);
    if (result.ok === true) {
      setMessage("");
      onCheck(result);
      return;
    }
    if (result.ok !== false) return;
    setMessage(result.message);
    if (result.layout) {
      onCheck({ ok: false, layout: result.layout, message: result.message });
    }
  }

  if (hidden) return null;

  const visual = (
    <svg
      className="net-grid"
      data-net-draw-grid=""
      data-workshop-net-parts=""
      aria-label="전개도 그리기 격자"
      viewBox={[
        bounds.left - 0.2,
        bounds.top - 0.2,
        bounds.width + 0.4,
        bounds.height + 0.4,
      ].join(" ")}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={cancel}
    >
      <defs>
        <pattern
          id={patternId}
          width={1}
          height={1}
          patternUnits="userSpaceOnUse"
        >
          <path d="M 1 0 H 0 V 1" className="workshop-draw-grid-line" />
        </pattern>
      </defs>
      <rect
        x={bounds.left - 0.2}
        y={bounds.top - 0.2}
        width={bounds.width + 0.4}
        height={bounds.height + 0.4}
        fill="transparent"
      />
      <rect
        x={bounds.left}
        y={bounds.top}
        width={bounds.width}
        height={bounds.height}
        className="workshop-draw-grid-base"
      />
      <rect
        x={bounds.left}
        y={bounds.top}
        width={bounds.width}
        height={bounds.height}
        fill={`url(#${patternId})`}
      />
      {layout.faces.map((face) => {
        const rect = rectOf(face);
        return (
          rect && (
            <rect
              key={face.id}
              className="net-face-shape"
              data-face-id={face.id}
              x={rect.left}
              y={rect.top}
              width={rect.width}
              height={rect.height}
            />
          )
        );
      })}
      <NetLinework
        layout={layout}
        attachmentGuides={guides}
        hideUnder={{
          bounds,
          segments: [...strokes, ...(preview ? [preview] : [])].filter(
            (stroke) => stroke.style === "dashed",
          ),
        }}
      />
      {strokes.map((stroke, index) => (
        <StrokeLine key={index} stroke={stroke} />
      ))}
      {preview && <StrokeLine stroke={preview} preview />}
      {anchor && (
        <circle data-net-draw-anchor="" cx={anchor.x} cy={anchor.y} r={0.12} />
      )}
    </svg>
  );
  const tools = (
    <WorkshopNetDrawTools
      tool={tool}
      hasStrokes={strokes.length > 0}
      message={message}
      onTool={setTool}
      onUndo={() => {
        setStrokes(strokes.slice(0, -1));
        setMessage("");
      }}
      onClear={() => {
        setStrokes([]);
        setMessage("");
      }}
      onConfirm={confirm}
    />
  );
  return (
    <section className="net-board-root" data-net-draw-workbench="">
      {renderLessonVisual(visual, visualTarget)}
      {renderLessonVisual(tools, toolTarget)}
    </section>
  );
}

function align(from: Point2, to: Point2): Point2 {
  return Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
    ? { ...to, y: from.y }
    : { ...to, x: from.x };
}

function StrokeLine({
  stroke,
  preview = false,
}: {
  stroke: DrawingStroke;
  preview?: boolean;
}) {
  return (
    <line
      data-net-draw-preview={preview ? stroke.style : undefined}
      data-net-draw-stroke={preview ? undefined : stroke.style}
      x1={stroke.from.x}
      y1={stroke.from.y}
      x2={stroke.to.x}
      y2={stroke.to.y}
      stroke={
        preview ? "#7c3e0a" : stroke.style === "dashed" ? "#b45309" : "#1d4ed8"
      }
      strokeWidth={3}
      strokeDasharray={stroke.style === "dashed" ? "7 5" : undefined}
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  );
}
