import {
  kindOf,
  WORKSHOP_FACES,
  type WorkshopPart,
} from "../progress/workshopParts";
import { workshopPartKindName } from "./WorkshopPartControls";
import { DEFAULT_WORKSHOP_FACE_COLOR } from "./workshopFacePainting";

type FountainBoxPickerProps = {
  parts: readonly WorkshopPart[];
  selectedId: string | null;
  placedPartIds: ReadonlySet<string>;
  disabled: boolean;
  onSelect: (partId: string) => void;
};

export function FountainBoxPicker({
  parts,
  selectedId,
  placedPartIds,
  disabled,
  onSelect,
}: FountainBoxPickerProps) {
  return (
    <div
      className="fountain-assembly__parts"
      role="group"
      aria-label="놓을 박스 선택"
    >
      {parts.map((part, index) => {
        const { width, height, depth } = part.dimensions;
        const kind = kindOf(part.dimensions);
        const paintedFace = WORKSHOP_FACES.find((face) => part.faces?.[face]);
        const color = paintedFace
          ? part.faces?.[paintedFace]?.color
          : DEFAULT_WORKSHOP_FACE_COLOR;
        return (
          <button
            key={part.id}
            type="button"
            className="fountain-assembly__part"
            data-testid="fountain-part"
            data-part-id={part.id}
            aria-pressed={selectedId === part.id}
            disabled={disabled}
            onClick={() => onSelect(part.id)}
          >
            <span className="fountain-assembly__part-label">
              <span
                className="fountain-assembly__part-swatch"
                data-kind={kind}
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              박스 {index + 1}
            </span>
            <small>
              {workshopPartKindName[kind]} · {[width, height, depth].join("×")}
            </small>
            {placedPartIds.has(part.id) && <small>배치함</small>}
          </button>
        );
      })}
    </div>
  );
}
