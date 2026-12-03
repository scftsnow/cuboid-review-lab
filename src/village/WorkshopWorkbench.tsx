import type { ReactNode } from "react";
import { LessonResultDialog } from "../lesson/LessonResultDialog";
import "./workbench.css";
import "./workbenchTools.css";

export function WorkshopWorkbench({
  label,
  title,
  onClose,
  children,
  feedback,
  visual,
}: {
  label: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  feedback?: ReactNode;
  visual?: ReactNode;
}) {
  return (
    <>
      {visual}
      <aside
        key={title}
        className="workbench-panel"
        aria-label={label}
        inert={!!feedback}
      >
        <header className="workbench-header">
          <p>{title}</p>
          <button type="button" aria-label="작업대 닫기" onClick={onClose}>
            ×
          </button>
        </header>
        {children}
      </aside>
      {feedback ? <LessonResultDialog>{feedback}</LessonResultDialog> : null}
    </>
  );
}

export function WorkshopNavigation({
  onPrevious,
  onNext,
  nextDisabled,
}: {
  onPrevious?: () => void;
  onNext?: () => void;
  nextDisabled?: boolean;
}) {
  if (!onPrevious && !onNext) return null;
  return (
    <div className="workbench-navigation">
      {onPrevious ? (
        <button type="button" onClick={onPrevious}>
          이전 단계
        </button>
      ) : null}
      {onNext ? (
        <button
          type="button"
          className="workbench-primary"
          onClick={onNext}
          disabled={nextDisabled}
        >
          다음 활동
        </button>
      ) : null}
    </div>
  );
}
