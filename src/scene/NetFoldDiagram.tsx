import type { KeyboardEvent } from "react";

type DiagramPart = {
  part: {
    kind: "face" | "edge" | "vertex";
    testId: string;
    foldedId: string;
    dash?: number;
  };
  points: readonly (readonly [number, number])[];
};

export function NetFoldDiagram({
  parts,
  highlighted,
  preferredIds,
  pickKind,
  onPick,
  flat,
}: {
  parts: readonly DiagramPart[];
  highlighted: ReadonlySet<string>;
  preferredIds?: readonly string[];
  pickKind?: "edge" | "vertex";
  onPick?: (id: string) => void;
  flat: boolean;
}) {
  const vertexAt = new Map<string, DiagramPart>();
  if (pickKind === "vertex") {
    for (const entry of parts) {
      if (entry.part.kind !== "vertex") continue;
      const key = entry.points[0]
        .map((coordinate) => coordinate.toFixed(3))
        .join(",");
      if (!vertexAt.has(key) || preferredIds?.includes(entry.part.testId)) {
        vertexAt.set(key, entry);
      }
    }
  }
  const vertices = new Set(vertexAt.values());

  function selectWithKey(event: KeyboardEvent, partId: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onPick?.(partId);
  }

  return (
    <svg
      className="fold-view__diagram"
      viewBox="0 0 400 280"
      role="group"
      aria-label="전개도와 대응 부분"
      data-pick-kind={pickKind}
    >
      {parts.map((entry) => {
        const { part, points } = entry;
        const partId = part.testId;
        const marked = highlighted.has(flat ? partId : part.foldedId);
        if (part.kind === "face")
          return (
            <polygon
              key={partId}
              points={points.map(([x, y]) => `${x},${y}`).join(" ")}
            />
          );
        if (part.kind === "vertex" && flat && !vertices.has(entry)) return null;
        const active = flat && !!onPick && part.kind === pickKind;
        const props = {
          "data-part-id": partId,
          "data-marked": marked ? "" : undefined,
          role: active ? "button" : undefined,
          "aria-label": active
            ? `${part.kind === "edge" ? "선분" : "점"} ${partId}`
            : undefined,
          tabIndex: active ? 0 : undefined,
          onClick: active ? () => onPick(partId) : undefined,
          onKeyDown: active
            ? (event: KeyboardEvent) => selectWithKey(event, partId)
            : undefined,
        };
        const [start, end = start] = points;
        const [x1, y1] = start;
        const [x2, y2] = end;
        if (part.kind === "edge")
          return (
            <g key={partId} {...props}>
              {active && (
                <rect
                  className="fold-view__edge-hit"
                  x={Math.min(x1, x2) - 8}
                  y={Math.min(y1, y2) - 8}
                  width={Math.abs(x2 - x1) + 16}
                  height={Math.abs(y2 - y1) + 16}
                />
              )}
              <line x1={x1} y1={y1} x2={x2} y2={y2} />
            </g>
          );
        if (pickKind !== "vertex") return null;
        return (
          <g key={partId} {...props}>
            {active && (
              <circle
                className="fold-view__vertex-hit"
                cx={x1}
                cy={y1}
                r={12}
              />
            )}
            <circle cx={x1} cy={y1} r={4.25} />
          </g>
        );
      })}
    </svg>
  );
}
