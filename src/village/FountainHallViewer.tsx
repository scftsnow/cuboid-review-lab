import type { ClassroomWorkDetail } from "../classroom/classroomWorkContract";
import { FountainAssemblyCanvas } from "./FountainAssemblyCanvas";

export function FountainHallViewer({
  detail,
  zoom,
  onZoom,
  onMove,
  deleting,
  onDelete,
  deleteError,
}: {
  detail: ClassroomWorkDetail | null;
  zoom: number;
  onZoom: (value: number) => void;
  onMove: (delta: -1 | 1) => void;
  deleting: boolean;
  onDelete?: () => void;
  deleteError: string | null;
}) {
  return (
    <div className="fountain-hall__stage">
      <button
        type="button"
        className="fountain-hall__arrow"
        data-testid="fountain-prev-work"
        data-direction="previous"
        aria-label="이전 작품"
        disabled={deleting}
        onClick={() => onMove(-1)}
      >
        ‹
      </button>
      <div
        className="fountain-hall__model"
        data-testid="fountain-readonly-scene"
        data-mode="hall"
        data-state={detail ? "ready" : "loading"}
        data-turn-rate={0.22}
      >
        <FountainAssemblyCanvas mode="hall" currentWork={detail} zoom={zoom} />
        <div
          className="fountain-hall__zoom"
          role="group"
          aria-label="작품 크기"
        >
          <button
            type="button"
            className="fountain-assembly__control"
            disabled={!detail || zoom === 5}
            onClick={() => onZoom(zoom + 1)}
          >
            + 확대
          </button>
          <button
            type="button"
            className="fountain-assembly__control"
            disabled={!detail || zoom === -3}
            onClick={() => onZoom(zoom - 1)}
          >
            − 축소
          </button>
        </div>
        <p className="fountain-hall__gesture">드래그해서 작품을 돌려 보세요.</p>
        {!detail && (
          <p className="fountain-assembly__preview" data-state="valid">
            작품을 불러오는 중…
          </p>
        )}
        {onDelete && (
          <div className="fountain-hall__delete">
            {deleteError && <p role="alert">{deleteError}</p>}
            <button
              type="button"
              className="fountain-assembly__control"
              disabled={deleting}
              onClick={onDelete}
              aria-label={detail ? `작품 삭제 ${detail.title}` : "작품 삭제"}
            >
              {deleting ? "삭제 중…" : "삭제"}
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="fountain-hall__arrow"
        data-testid="fountain-next-work"
        data-direction="next"
        aria-label="다음 작품"
        disabled={deleting}
        onClick={() => onMove(1)}
      >
        ›
      </button>
    </div>
  );
}
