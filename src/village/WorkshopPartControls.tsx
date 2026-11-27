import {
  kindOf,
  MAX_LENGTH,
  MIN_LENGTH,
  type BoxDimensions,
} from "../progress/workshopParts";

const axes = [
  { id: "width", label: "가로" },
  { id: "depth", label: "세로" },
  { id: "height", label: "높이" },
] as const;
export const workshopPartKindName = {
  cube: "정육면체",
  cuboid: "직육면체",
} as const;
export const workshopPartGesture = {
  rotate: "도형을 잡고 밀어 돌려 보세요.",
  draw: "도형 면을 잡고 선을 그어 보세요.",
  fill: "도형 면을 눌러 색을 칠해 보세요.",
} as const;

export function WorkshopPartControls({
  lengths,
  onChange,
}: {
  lengths: BoxDimensions;
  onChange: (next: BoxDimensions) => void;
}) {
  return (
    <>
      <div className="workbench-dimensions">
        {axes.map(({ id, label }) => (
          <div className="workbench-dimension" key={id} role="group">
            <span>{label}</span>
            <button
              type="button"
              aria-label={label + " 줄이기"}
              disabled={lengths[id] <= MIN_LENGTH}
              onClick={() => onChange({ ...lengths, [id]: lengths[id] - 1 })}
            >
              −
            </button>
            <output>{lengths[id]}</output>
            <button
              type="button"
              aria-label={label + " 늘리기"}
              disabled={lengths[id] >= MAX_LENGTH}
              onClick={() => onChange({ ...lengths, [id]: lengths[id] + 1 })}
            >
              +
            </button>
          </div>
        ))}
      </div>
      <p>
        현재 도형 <strong>{workshopPartKindName[kindOf(lengths)]}</strong>
      </p>
    </>
  );
}
