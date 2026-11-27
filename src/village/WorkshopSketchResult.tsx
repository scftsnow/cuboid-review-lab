import { useEffect, useRef } from "react";

export type SketchProblemResult = { correct: boolean; hint?: string };

export function WorkshopSketchResult({
  result,
  onClose,
}: {
  result: SketchProblemResult;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="workshop-sketch-result"
      aria-label="문제 결과"
      onClose={onClose}
    >
      <h2 data-outcome={result.correct ? "correct" : "incorrect"}>
        {result.correct ? "맞았어요!" : "다시 생각해 보세요"}
      </h2>
      {result.hint ? <p>{result.hint}</p> : null}
      <button
        type="button"
        className="workbench-primary"
        onClick={() => dialog.current?.close()}
      >
        확인
      </button>
    </dialog>
  );
}
