import { useEffect, useState, type ReactElement } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import {
  getClassroomWork,
  listClassroomWorks,
} from "../classroom/classroomClient";
import type {
  ClassroomWorkDetail,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import { FountainAssemblyCanvas } from "./FountainAssemblyCanvas";
import { FountainHallHeader } from "./FountainHallHeader";
import "./fountainAssembly.css";
import "./fountainHall.css";
export const FOUNTAIN_HALL_TURN_RADIANS_PER_SECOND = 0.22;

export function nextFountainHallIndex(
  count: number,
  current: number,
  delta: -1 | 1,
): number | null {
  if (count <= 0) return null;
  if (count === 1) return 0;
  return (current + delta + count) % count;
}

type HallStatus = "loading" | "ready" | "empty" | "error";
type HallErrorKind = "reconnect" | "retry";
type FountainHallProps = {
  session: ClassroomSession;
  initialWork?: ClassroomWorkSummary | null;
  onClose: () => void;
  onEdit?: (work: ClassroomWorkDetail) => void;
  onAssemble?: () => void;
};

export function FountainHall({
  session,
  initialWork,
  onClose,
  onEdit,
  onAssemble,
}: FountainHallProps): ReactElement {
  const [works, setWorks] = useState<readonly ClassroomWorkSummary[]>([]);
  const [index, setIndex] = useState(0);
  const [detail, setDetail] = useState<ClassroomWorkDetail | null>(null);
  const [status, setStatus] = useState<HallStatus>("loading");
  const [errorKind, setErrorKind] = useState<HallErrorKind>("retry");
  const [detailLoading, setDetailLoading] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [zoom, setZoom] = useState(0);

  function handleLoadError(error: unknown) {
    const code = error instanceof Error ? error.message : "";
    setErrorKind(
      code === "CLASSROOM_INVITE_EXPIRED" ||
        code === "CLASSROOM_UNTRUSTED_TARGET"
        ? "reconnect"
        : "retry",
    );
    setStatus("error");
  }

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setStatus("loading");
    setErrorKind("retry");
    setDetail(null);
    setDetailLoading(false);
    void Promise.resolve()
      .then(() => listClassroomWorks(session.token, controller.signal))
      .then((response) => {
        if (!active) return;
        const initialIndex = response.works.findIndex(
          ({ workId }) => workId === initialWork?.workId,
        );
        const next =
          initialWork && initialIndex === -1
            ? [initialWork, ...response.works]
            : response.works;
        setWorks(next);
        setIndex(Math.max(0, initialIndex));
        setStatus(next.length === 0 ? "empty" : "ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setWorks([]);
        setIndex(0);
        setDetail(null);
        handleLoadError(error);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [session.token, reloadToken, initialWork]);

  useEffect(() => {
    if (status !== "ready") return;
    const selected = works[index];
    if (!selected) return;
    const controller = new AbortController();
    let active = true;
    setDetail(null);
    setDetailLoading(true);
    void getClassroomWork(session.token, selected.workId, controller.signal)
      .then((response) => {
        if (!active) return;
        setDetail(response);
        setDetailLoading(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setDetail(null);
        setDetailLoading(false);
        handleLoadError(error);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [session.token, works, index, status]);

  const selected = status === "ready" ? (works[index] ?? null) : null;
  const sceneState =
    status === "error" ? "error" : detail ? "ready" : "loading";

  function move(delta: -1 | 1) {
    const next = nextFountainHallIndex(works.length, index, delta);
    if (next === null || next === index) return;
    setIndex(next);
    setZoom(0);
  }

  return (
    <section className="fountain-hall" data-testid="fountain-hall">
      <FountainHallHeader
        work={selected}
        onNew={onAssemble}
        onEdit={onEdit && detail?.canEdit ? () => onEdit(detail) : undefined}
        onClose={onClose}
      />
      {status === "error" ? (
        <>
          <div role="alert" className="fountain-hall__error">
            {errorKind === "reconnect"
              ? "학생 QR 연결이 만료되었거나 확인되지 않아요. 선생님에게 새 QR 코드를 요청해 다시 연결해 주세요."
              : "학급 작품을 불러오지 못했어요. 다시 시도해 주세요."}
          </div>
          {errorKind === "retry" ? (
            <button
              type="button"
              className="fountain-assembly__control"
              onClick={() => setReloadToken((value) => value + 1)}
            >
              다시 시도
            </button>
          ) : null}
        </>
      ) : null}
      {status === "loading" ? (
        <p role="status" className="fountain-assembly__status">
          학급 작품을 불러오는 중…
        </p>
      ) : null}
      {status === "empty" ? (
        <div className="fountain-hall__empty">
          <strong>등록된 작품이 없어요.</strong>
          <span>이 학급에 처음 작품을 등록해 보세요.</span>
        </div>
      ) : null}
      {selected ? (
        <>
          <div className="fountain-hall__stage">
            <button
              type="button"
              className="fountain-hall__arrow"
              data-testid="fountain-prev-work"
              data-direction="previous"
              aria-label="이전 작품"
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <div
              className="fountain-hall__model"
              data-testid="fountain-readonly-scene"
              data-mode="hall"
              data-state={sceneState}
              data-turn-rate={FOUNTAIN_HALL_TURN_RADIANS_PER_SECOND}
            >
              <FountainAssemblyCanvas
                mode="hall"
                currentWork={detail}
                zoom={zoom}
              />
              <div
                className="fountain-hall__zoom"
                role="group"
                aria-label="작품 크기"
              >
                <button
                  type="button"
                  className="fountain-assembly__control"
                  disabled={!detail || zoom === 5}
                  onClick={() => setZoom(zoom + 1)}
                >
                  + 확대
                </button>
                <button
                  type="button"
                  className="fountain-assembly__control"
                  disabled={!detail || zoom === -3}
                  onClick={() => setZoom(zoom - 1)}
                >
                  − 축소
                </button>
              </div>
              <p className="fountain-hall__gesture">
                드래그해서 작품을 돌려 보세요.
              </p>
              {detailLoading ? (
                <p className="fountain-assembly__preview" data-state="valid">
                  작품을 불러오는 중…
                </p>
              ) : null}
            </div>
            <button
              type="button"
              className="fountain-hall__arrow"
              data-testid="fountain-next-work"
              data-direction="next"
              aria-label="다음 작품"
              onClick={() => move(1)}
            >
              ›
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
