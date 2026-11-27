import type { SketchEdgeMap } from "../geometry/sketch";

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
  onPointClick: (pointId: string) => void;
  onEdgeClick: (key: string, isLocked: boolean) => void;
}

function viewBoxFor(positions: ReadonlyMap<string, Position>): string {
  const values = Array.from(positions.values());
  if (values.length === 0) return "0 0 320 240";
  const xs = values.map((position) => position.x);
  const ys = values.map((position) => position.y);
  const minX = Math.min(...xs) - 40;
  const minY = Math.min(...ys) - 40;
  const width = Math.max(Math.max(...xs) - Math.min(...xs) + 80, 1);
  const height = Math.max(Math.max(...ys) - Math.min(...ys) + 80, 1);
  return [minX, minY, width, height].join(" ");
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
}: SketchBoardCanvasProps) {
  return (
    <svg
      className="sketch-board-svg"
      data-testid="sketch-board-svg"
      viewBox={viewBoxFor(positions)}
      role="group"
      aria-label="겨냥도 점판"
    >
      {Object.entries(currentEdges).map(([key, style]) => {
        const [a, b] = key.split("|");
        const from = positions.get(a);
        const to = positions.get(b);
        if (!from || !to) return null;
        const isLocked = key in locked;
        return (
          <g
            key={key}
            data-testid="sketch-edge"
            data-edge-key={key}
            data-line-style={style}
            data-locked={isLocked}
            data-selected={selectedEdgeKey === key}
            role={disabled || isLocked ? undefined : "button"}
            tabIndex={disabled || isLocked ? undefined : 0}
            aria-label={
              disabled
                ? undefined
                : style === "solid"
                  ? "실선 모서리"
                  : "점선 모서리"
            }
            onClick={() => onEdgeClick(key, isLocked)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onEdgeClick(key, isLocked);
              }
            }}
          >
            <line
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={selectedEdgeKey === key ? "#b45309" : "#243b55"}
              strokeWidth={selectedEdgeKey === key ? 3.5 : 2.5}
              strokeDasharray={style === "dashed" ? "7 5" : undefined}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {!disabled ? (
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

      {!disabled
        ? Array.from(positions.entries()).map(([pointId, position], index) => {
            return (
              <g
                key={pointId}
                data-testid="sketch-point"
                data-point-id={pointId}
                role="button"
                tabIndex={0}
                aria-label={`꼭짓점 ${index + 1}`}
                aria-pressed={firstPointId === pointId}
                onClick={() => onPointClick(pointId)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onPointClick(pointId);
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
                  stroke={firstPointId === pointId ? "#b45309" : "#243b55"}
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
