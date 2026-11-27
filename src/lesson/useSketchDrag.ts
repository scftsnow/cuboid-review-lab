import { useRef, useState, type PointerEvent } from "react";

type Position = { x: number; y: number };
type Drag = { pointerId: number; from: string; cursor: Position };

export function useSketchDrag(
  positions: ReadonlyMap<string, Position>,
  onConnect?: (from: string, to: string) => void,
) {
  const active = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<Drag | null>(null);

  function svgPoint(event: PointerEvent<SVGSVGElement>) {
    const transform = event.currentTarget.getScreenCTM();
    return transform
      ? new DOMPoint(event.clientX, event.clientY).matrixTransform(
          transform.inverse(),
        )
      : null;
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (!onConnect || active.current || event.button !== 0) return;
    const from = (event.target as Element)
      .closest("[data-point-id]")
      ?.getAttribute("data-point-id");
    const cursor = from && positions.get(from);
    if (!from || !cursor) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const drag = { pointerId: event.pointerId, from, cursor };
    active.current = drag;
    setPreview(drag);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const drag = active.current;
    if (drag?.pointerId !== event.pointerId) return;
    const cursor = svgPoint(event);
    if (cursor) setPreview({ ...drag, cursor });
  }

  function cancel(event: PointerEvent<SVGSVGElement>) {
    if (active.current?.pointerId !== event.pointerId) return;
    active.current = null;
    setPreview(null);
  }

  function end(event: PointerEvent<SVGSVGElement>) {
    const drag = active.current;
    if (drag?.pointerId !== event.pointerId) return;
    const cursor = svgPoint(event);
    cancel(event);
    if (!cursor) return;
    let closest: string | undefined;
    let distance = 24;
    for (const [id, point] of positions) {
      const candidate = Math.hypot(point.x - cursor.x, point.y - cursor.y);
      if (candidate >= distance) continue;
      closest = id;
      distance = candidate;
    }
    if (closest && closest !== drag.from) onConnect?.(drag.from, closest);
  }

  return {
    preview,
    pointer: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    },
  };
}
