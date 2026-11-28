import { useEffect, useRef, type ReactNode } from "react";
import "./lessonResultDialog.css";

const SAVE_RETRY_NOTICE = "저장에 실패했어요. 다시 시도해 주세요.";
function saveRetryMessage(error: string): string {
  return error === "WORKSHOP_REWARDS_WRITE_FAILED" ? SAVE_RETRY_NOTICE : error;
}

export function LessonResultDialog({
  children,
  onDismiss,
}: {
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="lesson-result-dialog"
      aria-label="문제 결과"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss?.();
      }}
    >
      {children}
    </dialog>
  );
}

export function PracticeResultDialog({
  correct,
  explanation,
  title,
  onConfirm,
  error,
}: {
  correct: boolean;
  explanation?: string;
  title?: string;
  onConfirm: () => void;
  error?: string | null;
}) {
  return (
    <LessonResultDialog onDismiss={onConfirm}>
      <section
        className={`feedback-panel feedback-panel--${correct ? "success" : "retry"}`}
      >
        <div className="feedback-outcome">
          <span aria-hidden="true">{correct ? "✓" : "✗"}</span>
          <strong>
            {title ?? (correct ? "정답입니다" : "다시 생각해 보세요")}
          </strong>
        </div>
        {explanation ? (
          <p className="feedback-explanation">{explanation}</p>
        ) : null}
        {error ? <p role="alert">{saveRetryMessage(error)}</p> : null}
        <div role="group" aria-label="결과 조작">
          <button type="button" onClick={onConfirm}>
            확인
          </button>
        </div>
      </section>
    </LessonResultDialog>
  );
}
