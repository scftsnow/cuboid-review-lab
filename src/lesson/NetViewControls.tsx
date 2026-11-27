export function NetViewControls({
  showFold,
  foldProgress,
  onShowFlat,
  onFold,
}: {
  showFold: boolean;
  foldProgress: number;
  onShowFlat: () => void;
  onFold: (progress: number) => void;
}) {
  return (
    <>
      <div
        className="workbench-row"
        role="group"
        aria-label="어떤 모양을 볼까요?"
      >
        <button
          type="button"
          data-net-view="flat"
          aria-pressed={!showFold}
          onClick={onShowFlat}
        >
          펼친 모습
        </button>
        <button
          type="button"
          data-net-view="fold"
          aria-pressed={showFold}
          onClick={() => onFold(1)}
        >
          접어 보기
        </button>
      </div>
      <label>
        접는 정도
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={foldProgress}
          data-testid="fold-slider"
          onChange={(event) => onFold(Number(event.target.value))}
        />
      </label>
    </>
  );
}
