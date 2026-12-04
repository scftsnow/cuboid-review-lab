import type { CSSProperties } from "react";
import {
  MAX_WORKSHOP_STROKE_WIDTH,
  MIN_WORKSHOP_STROKE_WIDTH,
} from "../progress/workshopParts";

export function FountainBrushControls({
  color,
  strokeWidth,
  showStrokeWidth,
  disabled,
  onColorChange,
  onStrokeWidthChange,
}: {
  color: string;
  strokeWidth: number;
  showStrokeWidth: boolean;
  disabled: boolean;
  onColorChange: (value: string) => void;
  onStrokeWidthChange: (value: number) => void;
}) {
  return (
    <div className="fountain-brush">
      <label>
        색상
        <input
          type="color"
          value={color}
          disabled={disabled}
          onChange={(event) => onColorChange(event.currentTarget.value)}
        />
      </label>
      {showStrokeWidth && (
        <label className="fountain-brush__width">
          선 두께
          <input
            type="range"
            min={MIN_WORKSHOP_STROKE_WIDTH}
            max={MAX_WORKSHOP_STROKE_WIDTH}
            step={0.01}
            value={strokeWidth}
            aria-valuetext={Math.round(strokeWidth * 100) + "%"}
            disabled={disabled}
            onChange={(event) =>
              onStrokeWidthChange(event.currentTarget.valueAsNumber)
            }
            style={
              {
                "--fountain-brush-track": 2 + strokeWidth * 100 + "px",
              } as CSSProperties
            }
          />
        </label>
      )}
    </div>
  );
}
