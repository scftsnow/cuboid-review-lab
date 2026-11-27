import type { EdgeStyle, SketchEdgeMap } from "../geometry/sketch";
import type { MouseEvent, ReactNode } from "react";
import { useSketchDrag } from "./useSketchDrag";

interface Position {
  x: number;
  y: number;
}

export interface SketchBoardCanvasProps {
  positions: ReadonlyMap<string, Position>;
  currentEdges: Readonly<SketchEdgeMap>;
  locked: Readonly<SketchEdgeMap>;
  firstPointId: string | null;
  selectedEdgeKey: string | null;
  disabled: boolean;
  onPointClick?: (pointId: string) => void;
  onEdgeClick?: (key: string, isLocked: boolean) => void;
  onConnect?: (from: string, to: string) => void;
  dragStyle?: EdgeStyle;
  markedEdges?: ReadonlySet<string>;
  onWorkbench?: boolean;
  showPoints?: boolean;
  viewId?: string;
  children?: ReactNode;
  edgeColor?: string;
}

function viewBoxFor(
  positions: ReadonlyMap<string, Position>,
  padding: number,
): string {
  const values = Array.from(positions.values());
  if (values.length === 0) return "0 0 320 240";
  const xs = values.map((position) => position.x);
  const ys = values.map((position) => position.y);
  const minX = Math.min(...xs) - padding;
  const minY = Math.min(...ys) - padding;
  const width = Math.max(Math.max(...xs) - Math.min(...xs) + 2 * padding, 1);
  const height = Math.max(Math.max(...ys) - Math.min(...ys) + 2 * padding, 1);
  return [minX, minY, width, height].join(" ");
}

function distanceToSegment(point: Position, start: Position, end: Position) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const fraction =
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy);
  const withinSegment = Math.max(0, Math.min(1, fraction));
  return Math.hypot(
    point.x - start.x - dx * withinSegment,
    point.y - start.y - dy * withinSegment,
  );
}

export function SketchBoardCanvas({
  positions,
  currentEdges,
  locked,
  firstPointId,
  selectedEdgeKey,
  disabled,
  onPointClick,
  onEdgeClick,
  onConnect,
  dragStyle,
  markedEdges,
  onWorkbench,
  showPoints,
  viewId,
  children,
  edgeColor = "#243b55",
}: SketchBoardCanvasProps) {
  const { preview, pointer } = useSketchDrag(positions, onConnect);
  const from = preview && positions.get(preview.from);
  function selectNearestEdge(event: MouseEvent<SVGSVGElement>) {
    const transform = event.currentTarget.getScreenCTM();
    if (!transform) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      transform.inverse(),
    );
    let nearest: string | undefined;
    let distance = 12;
    for (const key of Object.keys(currentEdges)) {
      const [a, b] = key.split("|");
      const start = positions.get(a);
      const end = positions.get(b);
      if (!start || !end) continue;
      const candidate = distanceToSegment(point, start, end);
      if (candidate >= distance) continue;
      nearest = key;
      distance = candidate;
    }
    if (nearest) onEdgeClick?.(nearest, nearest in locked);
  }

  return (
    <svg
      className="sketch-board-svg"
      data-testid="sketch-board-svg"
      data-on-workbench={onWorkbench ? "" : undefined}
      data-view-id={viewId}
      viewBox={viewBoxFor(positions, onWorkbench ? 28 : 40)}
      role="group"
      aria-label="겨냥도 점판"
      onClick={
        onWorkbench && !disabled && onEdgeClick ? selectNearestEdge : undefined
      }
      {...pointer}
    >
      {children}
      {Object.entries(currentEdges).map(([key, style]) => {
        const [a, b] = key.split("|");
        const from = positions.get(a);
        const to = positions.get(b);
        if (!from || !to) return null;
        const isLocked = key in locked;
        const selected = selectedEdgeKey === key || markedEdges?.has(key);
        const selectable = !disabled && !isLocked && !!onEdgeClick;
        return (
          <g
            key={key}
            data-testid="sketch-edge"
            data-edge-key={key}
            data-line-style={style}
            data-locked={isLocked}
            data-selected={!!selected}
            role={selectable ? "button" : undefined}
            tabIndex={selectable ? 0 : undefined}
            aria-pressed={selectable && markedEdges ? !!selected : undefined}
            aria-label={
              disabled
                ? undefined
                : style === "solid"
                  ? "실선 모서리"
                  : "점선 모서리"
            }
            onClick={
              !onWorkbench && !disabled && onEdgeClick
                ? () => onEdgeClick(key, isLocked)
                : undefined
            }
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onEdgeClick?.(key, isLocked);
              }
            }}
          >
            <line
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={
                selected ? (onWorkbench ? "#ffcb61" : "#b45309") : edgeColor
              }
              strokeWidth={selected ? 5 : onWorkbench ? 4 : 2.5}
              strokeDasharray={style === "dashed" ? "7 5" : undefined}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {!disabled && onEdgeClick ? (
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="transparent"
                strokeWidth={20}
                pointerEvents="stroke"
              />
            ) : null}
          </g>
        );
      })}

      {preview && from ? (
        <line
          x1={from.x}
          y1={from.y}
          x2={preview.cursor.x}
          y2={preview.cursor.y}
          stroke="#ffcb61"
          strokeWidth={3}
          strokeDasharray={dragStyle === "dashed" ? "7 5" : undefined}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}

      {!disabled && (showPoints || onPointClick || onConnect)
        ? Array.from(positions.entries()).map(([pointId, position], index) => {
            return (
              <g
                key={pointId}
                data-testid="sketch-point"
                data-point-id={pointId}
                role={onPointClick ? "button" : undefined}
                tabIndex={onPointClick ? 0 : undefined}
                aria-label={`꼭짓점 ${index + 1}`}
                aria-pressed={
                  onPointClick ? firstPointId === pointId : undefined
                }
                onClick={onPointClick ? () => onPointClick(pointId) : undefined}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onPointClick?.(pointId);
                  }
                }}
              >
                <circle
                  className="sketch-point-hit"
                  cx={position.x}
                  cy={position.y}
                  r={24}
                  fill="transparent"
                />
                <circle
                  className="sketch-point-marker"
                  cx={position.x}
                  cy={position.y}
                  r={firstPointId === pointId ? 5 : 3.5}
                  fill={firstPointId === pointId ? "#b45309" : "#ffffff"}
                  stroke={firstPointId === pointId ? "#b45309" : edgeColor}
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              </g>
            );
          })
        : null}
    </svg>
  );
}

export default SketchBoardCanvas;
