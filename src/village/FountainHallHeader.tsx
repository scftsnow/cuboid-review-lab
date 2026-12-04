import type { ClassroomWorkSummary } from "../classroom/classroomWorkContract";

export function FountainHallHeader({
  work,
  onNew,
  edit,
  onClose,
}: {
  work: ClassroomWorkSummary | null;
  onNew?: () => void;
  edit?: { label: string; action: () => void };
  onClose: () => void;
}) {
  return (
    <header className="fountain-hall__toolbar">
      <h2 className="fountain-hall__title">작품 전시장</h2>
      <div className="fountain-hall__header" aria-live="polite">
        {work && (
          <>
            <strong
              className="fountain-hall__title"
              data-testid="fountain-work-title"
            >
              {work.title}
            </strong>
            <span
              className="fountain-hall__author"
              data-testid="fountain-work-author"
            >
              {`-${work.authorName}-`}
            </span>
          </>
        )}
      </div>
      <div className="fountain-hall__actions">
        {edit && (
          <button
            type="button"
            className="fountain-assembly__control"
            onClick={edit.action}
          >
            {edit.label}
          </button>
        )}
        {onNew && (
          <button
            type="button"
            className="fountain-assembly__control"
            onClick={onNew}
          >
            새 작품 만들기
          </button>
        )}
        <button
          type="button"
          className="fountain-assembly__control"
          onClick={onClose}
        >
          닫기
        </button>
      </div>
    </header>
  );
}
