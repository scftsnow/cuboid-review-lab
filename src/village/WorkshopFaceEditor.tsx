import "./workshopPartEditor.css";
import type { PartEditMode } from "./workshopPartEditorPointer";

const MODES = [
  { mode: "rotate", label: "돌리기" },
  { mode: "draw", label: "그리기" },
  { mode: "fill", label: "면 색칠" },
] as const;

export function WorkshopFaceEditor({
  mode,
  color,
  canUndo,
  canRedo,
  onModeChange,
  onColorChange,
  onUndo,
  onRedo,
}: {
  mode: PartEditMode;
  color: string;
  canUndo: boolean;
  canRedo: boolean;
  onModeChange: (mode: PartEditMode) => void;
  onColorChange: (color: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <section aria-label="박스 꾸미기">
      <div role="group" aria-label="편집 모드">
        {MODES.map((item) => (
          <button
            key={item.mode}
            type="button"
            aria-label={item.label}
            aria-pressed={mode === item.mode}
            onClick={() => onModeChange(item.mode)}
          >
            {item.label}
          </button>
        ))}
        <label>
          색상
          <input
            aria-label="색상"
            type="color"
            value={color}
            onInput={(event) => onColorChange(event.currentTarget.value)}
            onChange={(event) => onColorChange(event.target.value)}
          />
        </label>
        <div role="group" aria-label="실행 취소와 다시 실행">
          <button
            type="button"
            aria-label="실행 취소"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <span aria-hidden="true">↶</span>
          </button>
          <button
            type="button"
            aria-label="다시 실행"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <span aria-hidden="true">↷</span>
          </button>
        </div>
      </div>
    </section>
  );
}
