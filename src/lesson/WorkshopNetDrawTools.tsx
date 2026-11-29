import type { DrawingStyle } from "./workshopNetDrawing";

export function WorkshopNetDrawTools({
  tool,
  hasStrokes,
  message,
  onTool,
  onUndo,
  onClear,
  onConfirm,
}: {
  tool: DrawingStyle;
  hasStrokes: boolean;
  message: string;
  onTool: (tool: DrawingStyle) => void;
  onUndo: () => void;
  onClear: () => void;
  onConfirm: () => void;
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
          되돌리기
        </button>
        <button
          type="button"
          data-net-draw-action="clear"
          disabled={!hasStrokes}
          onClick={onClear}
        >
          지우기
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
