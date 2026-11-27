import type { WorkshopFaceDesign } from "../progress/workshopParts";

export const DEFAULT_WORKSHOP_FACE_COLOR = "#65aa9b";

const BRUSH_WIDTH_RATIO = 0.04;

export function drawWorkshopFace(
  canvas: HTMLCanvasElement,
  design?: WorkshopFaceDesign,
): void {
  const context = canvas.getContext("2d");
  if (!context) return;

  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = design?.color ?? DEFAULT_WORKSHOP_FACE_COLOR;
  context.fillRect(0, 0, width, height);

  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = Math.max(2, Math.min(width, height) * BRUSH_WIDTH_RATIO);

  for (const stroke of design?.strokes ?? []) {
    const points = stroke.points;
    const first = points[0];
    if (!first) continue;

    context.beginPath();
    context.strokeStyle = stroke.color;
    context.fillStyle = stroke.color;

    if (points.length === 1) {
      context.arc(
        first.x * width,
        first.y * height,
        context.lineWidth / 2,
        0,
        Math.PI * 2,
      );
      context.fill();
      continue;
    }

    context.moveTo(first.x * width, first.y * height);
    for (let index = 1; index < points.length; index += 1) {
      const point = points[index];
      if (!point) continue;
      context.lineTo(point.x * width, point.y * height);
    }
    context.stroke();
  }
}
