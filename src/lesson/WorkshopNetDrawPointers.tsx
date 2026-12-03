import type { PointerEvent } from "react";
import type { Point2, Rect } from "../geometry/netLayoutGeometry";

export function DrawingIntersections({ bounds }: { bounds: Rect }) {
  return Array.from({ length: bounds.height + 1 }, (_, row) =>
    Array.from({ length: bounds.width + 1 }, (_, column) => {
      const x = bounds.left + column;
      const y = bounds.top + row;
      return (
        <circle
          key={`${x},${y}`}
          data-draw-x={x}
          data-draw-y={y}
          cx={x}
          cy={y}
          r={0.24}
          fill="transparent"
          pointerEvents="all"
          aria-hidden="true"
        />
      );
    }),
  );
}

type DrawingEvent = PointerEvent<SVGSVGElement>;
export type ActiveDrawingPointer = {
  id: number;
  from: Point2;
  pressed: Point2;
  screen: Point2;
};

export function drawingPointOf(
  event: DrawingEvent,
  bounds: Rect,
): Point2 | null {
  const hit =
    event.type === "pointerdown" && event.target instanceof Element
      ? event.target
      : document.elementFromPoint(event.clientX, event.clientY);
  if (
    hit &&
    event.currentTarget.contains(hit) &&
    hit.hasAttribute("data-draw-x")
  )
    return {
      x: Number(hit.getAttribute("data-draw-x")),
      y: Number(hit.getAttribute("data-draw-y")),
    };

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

export function startDrawingPointer(
  event: DrawingEvent,
  bounds: Rect,
  anchor: Point2 | null,
): ActiveDrawingPointer | null {
  const pressed = drawingPointOf(event, bounds);
  if (!pressed) return null;
  return {
    id: event.pointerId,
    from: anchor ?? pressed,
    pressed,
    screen: { x: event.clientX, y: event.clientY },
  };
}

export function finishDrawingPoint(
  event: DrawingEvent,
  bounds: Rect,
  active: ActiveDrawingPointer,
) {
  const { x, y } = active.screen;
  return Math.hypot(event.clientX - x, event.clientY - y) < 5
    ? active.pressed
    : drawingPointOf(event, bounds);
}
