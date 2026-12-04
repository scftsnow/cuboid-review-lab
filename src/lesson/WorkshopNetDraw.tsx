import { useMemo, useRef, useState, type PointerEvent } from "react";
import { rectOf, type Point2 } from "../geometry/netLayoutGeometry";
import { renderLessonVisual } from "./lessonVisual";
import { NetLinework } from "./NetLinework";
// prettier-ignore
import { attachmentGuides, completeWorkshopDrawing, drawingBounds, type DrawingStroke, type DrawingStyle, type FoldableDrawing } from "./workshopNetDrawing";
import type { WorkshopDrawingCase } from "./workshopNetDrawingCases";
// prettier-ignore
import { DrawingIntersections, drawingPointOf, finishDrawingPoint, startDrawingPointer, type ActiveDrawingPointer } from "./WorkshopNetDrawPointers";
import "./workshopNetDraw.css";

type Props = WorkshopDrawingCase & {
  visualTarget?: HTMLElement | null;
  toolTarget?: HTMLElement | null;
  onCheck: (result: FoldableDrawing) => void;
  hidden: boolean;
};
type Span = [boolean, number, number, number];
type Segment = { from: Point2; to: Point2 };
const TOAST_STYLE = { color: "#9a3412", padding: "4px 0" };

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
  const [toast, setToast] = useState(false);
  const pointer = useRef<ActiveDrawingPointer | null>(null);
  const toastTimer = useRef<number | null>(null);
  const patternId = "workshop-drawing-grid-" + layout.kind;
  const bounds = drawingBounds();
  const guides = useMemo(
    () => attachmentGuides(layout, missingFaces),
    [layout, missingFaces],
  );

  function start(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current || event.button !== 0) return;
    pointer.current = startDrawingPointer(event, bounds, anchor);
    if (pointer.current) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const active = pointer.current;
    if (active?.id !== event.pointerId) return;
    const point = drawingPointOf(event, bounds);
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
    const point = finishDrawingPoint(event, bounds, active);
    const to = point && align(from, point);
    cancel();
    if (!to) return;
    if (from.x === to.x && from.y === to.y) {
      setAnchor(anchor ? null : from);
      setMessage(anchor ? "" : "첫 점을 골랐어요. 이어질 점을 눌러 주세요.");
      return;
    }
    const candidate = { from, to, style: tool };
    if (hasOccupiedDrawingSpan(layout, guides, strokes, candidate)) {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      setToast(true);
      toastTimer.current = window.setTimeout(() => setToast(false), 1600);
      return;
    }
    setStrokes((current) => [...current, candidate]);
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

  const { left: l, top: t, width: w, height: h } = bounds;
  const hiddenSegments = [...strokes, ...(preview ? [preview] : [])].filter(
    (stroke) => stroke.style === "dashed",
  );
  // prettier-ignore
  const visual = (
    <svg className="net-grid" data-net-draw-grid="" data-workshop-net-parts="" aria-label="전개도 그리기 격자"
      viewBox={[l - 0.2, t - 0.2, w + 0.4, h + 0.4].join(" ")}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel}>
      <defs><pattern id={patternId} width={1} height={1} patternUnits="userSpaceOnUse"><path d="M 1 0 H 0 V 1" className="workshop-draw-grid-line" /></pattern></defs>
      <rect x={l - 0.2} y={t - 0.2} width={w + 0.4} height={h + 0.4} fill="transparent" />
      <rect x={l} y={t} width={w} height={h} className="workshop-draw-grid-base" />
      <rect x={l} y={t} width={w} height={h} fill={`url(#${patternId})`} />
      {layout.faces.map((face) => {
        const rect = rectOf(face);
        return rect && <rect key={face.id} className="net-face-shape" data-face-id={face.id} x={rect.left} y={rect.top} width={rect.width} height={rect.height} />;
      })}
      <NetLinework layout={layout} attachmentGuides={guides} hideUnder={{ bounds, segments: hiddenSegments }} />
      {strokes.map((stroke, index) => <StrokeLine key={index} stroke={stroke} />)}
      {preview && <StrokeLine stroke={preview} preview />}
      {anchor && <circle data-net-draw-anchor="" cx={anchor.x} cy={anchor.y} r={0.12} />}
      <DrawingIntersections bounds={bounds} />
    </svg>
  );
  // prettier-ignore
  const tools = (<div><div className="net-board-actions" role="group" aria-label="선 종류와 전개도 조작">
    {(["solid", "dashed"] as const).map((style) => <button key={style} type="button" data-net-tool={style} aria-pressed={tool === style} onClick={() => setTool(style)}>{style === "solid" ? "실선" : "점선"}</button>)}
    <button type="button" data-net-draw-action="undo" disabled={!strokes.length} onClick={() => { setStrokes((current) => current.slice(0, -1)); setMessage(""); }}>되돌리기</button>
    <button type="button" data-net-draw-action="confirm" onClick={confirm}>확인</button>
  </div><p role="status" data-net-draw-message="">{message}</p></div>);
  return (
    <section className="net-board-root" data-net-draw-workbench="">
      {toast && (
        <p data-net-draw-toast="" role="status" style={TOAST_STYLE}>
          이미 선이 있는 곳에는 그릴 수 없어요.
        </p>
      )}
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

// prettier-ignore
function span(from: Point2, to: Point2): Span | null {
  if (from.y === to.y && from.x !== to.x) return [true, from.y, Math.min(from.x, to.x), Math.max(from.x, to.x)];
  if (from.x === to.x && from.y !== to.y) return [false, from.x, Math.min(from.y, to.y), Math.max(from.y, to.y)];
  return null;
}

function spans(segments: readonly Segment[]): Span[] {
  return segments.flatMap(({ from, to }) => {
    const value = span(from, to);
    return value ? [value] : [];
  });
}

function overlaps(a: Span, b: Span): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] < b[3] && b[2] < a[3];
}

// prettier-ignore
function fixedSpans(layout: WorkshopDrawingCase["layout"], guides: readonly string[]): Span[] {
  const marked = new Set(guides);
  return spans(layout.faces.flatMap((face) => {
    const rect = rectOf(face);
    if (!rect) return [];
    const c = [{ x: rect.left, y: rect.top }, { x: rect.right, y: rect.top }, { x: rect.right, y: rect.bottom }, { x: rect.left, y: rect.bottom }];
    return c.flatMap((from, index) => marked.has(`${face.id}:edge:${index}`) ? [] : [{ from, to: c[(index + 1) % 4] }]);
  }));
}

// prettier-ignore
function hasOccupiedDrawingSpan(layout: WorkshopDrawingCase["layout"], guides: readonly string[], strokes: readonly DrawingStroke[], candidate: DrawingStroke): boolean {
  const target = span(candidate.from, candidate.to);
  if (!target) return false;
  return [...fixedSpans(layout, guides), ...spans(strokes)].some((value) => overlaps(target, value));
}

function StrokeLine({
  stroke,
  preview = false,
}: {
  stroke: DrawingStroke;
  preview?: boolean;
}) {
  const style = stroke.style;
  const marker = preview ? "data-net-draw-preview" : "data-net-draw-stroke";
  return (
    // prettier-ignore
    <line {...{ [marker]: style }} x1={stroke.from.x} y1={stroke.from.y} x2={stroke.to.x} y2={stroke.to.y} stroke={preview ? "#7c3e0a" : style === "dashed" ? "#b45309" : "#1d4ed8"} strokeWidth={3} strokeDasharray={style === "dashed" ? "7 5" : undefined} vectorEffect="non-scaling-stroke" pointerEvents="none" />
  );
}
