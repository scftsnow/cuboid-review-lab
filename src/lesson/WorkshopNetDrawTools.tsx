import type { DrawingStyle } from "./workshopNetDrawing";

export function WorkshopNetDrawTools({
  tool,
  hasStrokes,
  message,
  onTool,
  onUndo,
  onConfirm,
}: {
  tool: DrawingStyle;
  hasStrokes: boolean;
  message: string;
  onTool: (tool: DrawingStyle) => void;
  onUndo: () => void;
  onConfirm: () => void;
  [prop: string]: unknown;
}) {
  return (
    <div>
      <div
        className="net-board-actions"
        role="group"
        aria-label="선 종류와 전개도 조작"
      >
        {(["solid", "dashed"] as const).map((style) => (
          <button
            key={style}
            type="button"
            data-net-tool={style}
            aria-pressed={tool === style}
            onClick={() => onTool(style)}
          >
            {style === "solid" ? "실선" : "점선"}
          </button>
        ))}
        <button
          type="button"
          data-net-draw-action="undo"
          disabled={!hasStrokes}
          onClick={onUndo}
        >
          실행 취소
        </button>
        <button
          type="button"
          data-net-draw-action="confirm"
          onClick={onConfirm}
        >
          확인
        </button>
      </div>
      <p role="status" data-net-draw-message="">
        {message}
      </p>
    </div>
  );
}
