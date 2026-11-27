import { renderLessonVisual } from "./lessonVisual";

export type FacePickCategory =
  "opposite" | "side" | "parallel" | "perpendicular";
export type FacePickMode = "base" | FacePickCategory;
export const FACE_CATEGORY_LABELS: Record<FacePickCategory, string> = {
  opposite: "다른 밑면",
  side: "옆면",
  parallel: "평행인 면",
  perpendicular: "수직인 면",
};

export function FacesWorkshopPrompt({
  baseLabel,
  categories,
  mode,
  selection,
  onMode,
  toolTarget,
}: {
  baseLabel: string;
  categories: readonly FacePickCategory[];
  mode: FacePickMode;
  selection: Readonly<Record<FacePickCategory, readonly string[]>>;
  onMode: (mode: FacePickMode) => void;
  toolTarget?: HTMLElement | null;
}) {
  const first = categories[0];
  return (
    <>
      <p>
        {mode === "base"
          ? "도형을 돌려 보고 기준으로 삼을 면을 직접 누르세요."
          : `주황색 ${baseLabel}을 기준으로 ${FACE_CATEGORY_LABELS[mode]} ${mode === first ? "한 개" : "네 개"}를 도형에서 직접 누르세요.`}
      </p>
      {renderLessonVisual(
        <div className="workbench-row" role="group" aria-label="고를 면의 종류">
          <button
            type="button"
            data-face-pick-mode="base"
            aria-pressed={mode === "base"}
            onClick={() => onMode("base")}
          >
            기준 면
          </button>
          {categories.map((category) => (
            <button
              type="button"
              data-face-pick-mode={category}
              key={category}
              aria-pressed={mode === category}
              onClick={() => onMode(category)}
            >
              {FACE_CATEGORY_LABELS[category]} {selection[category].length}/
              {category === first ? 1 : 4}
            </button>
          ))}
        </div>,
        toolTarget,
      )}
    </>
  );
}
