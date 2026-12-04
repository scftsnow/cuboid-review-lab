import {
  DEFAULT_WORKSHOP_STROKE_WIDTH,
  type WorkshopFaceDesign,
} from "../progress/workshopParts";

export const DEFAULT_WORKSHOP_FACE_COLOR = "#65aa9b";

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
  const shortSide = Math.min(width, height);

  for (const stroke of design?.strokes ?? []) {
    const points = stroke.points;
    const first = points[0];
    if (!first) continue;

    context.lineWidth = Math.max(
      stroke.width === undefined ? 2 : 1,
      shortSide * (stroke.width ?? DEFAULT_WORKSHOP_STROKE_WIDTH),
    );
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
