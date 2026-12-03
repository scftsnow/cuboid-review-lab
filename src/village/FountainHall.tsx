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
import { FountainHallViewer } from "./FountainHallViewer";
import { deleteClassroomWork } from "../classroom/classroomWorkDelete";
import { FountainHallHeader } from "./FountainHallHeader";
import "./fountainAssembly.css";
import "./fountainHall.css";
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
  onEditPart?: () => void;
  onAssemble?: () => void;
};

export function FountainHall({
  session,
  initialWork,
  onClose,
  onEdit,
  onEditPart,
  onAssemble,
}: FountainHallProps): ReactElement {
  const [works, setWorks] = useState<readonly ClassroomWorkSummary[]>([]);
  const [index, setIndex] = useState(0);
  const [detail, setDetail] = useState<ClassroomWorkDetail | null>(null);
  const [status, setStatus] = useState<HallStatus>("loading");
  const [errorKind, setErrorKind] = useState<HallErrorKind>("retry");
  const [reloadToken, setReloadToken] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
    void Promise.resolve()
      .then(() => listClassroomWorks(session.token, controller.signal))
      .then((response) => {
        if (!active) return;
        const initialIndex = response.works.findIndex(
          ({ workId }) => workId === initialWork?.workId,
        );
        const next = response.works;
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
    void getClassroomWork(session.token, selected.workId, controller.signal)
      .then((response) => {
        if (!active) return;
        setDetail(response);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setDetail(null);
        handleLoadError(error);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [session.token, works, index, status]);

  const selected = status === "ready" ? (works[index] ?? null) : null;
  const currentWork =
    detail && detail.workId === selected?.workId ? detail : null;
  const canDelete =
    currentWork && (session.role === "teacher" || currentWork.canEdit === true);
  const edit =
    onEdit && currentWork?.canEdit
      ? { label: "내 작품 수정", action: () => onEdit(currentWork) }
      : onEditPart
        ? { label: "내 박스 꾸미기", action: onEditPart }
        : undefined;

  function move(delta: -1 | 1) {
    const next = nextFountainHallIndex(works.length, index, delta);
    if (next === null || next === index) return;
    setIndex(next);
    setZoom(0);
    setDeleteError(null);
  }

  async function deleteWork() {
    if (
      !currentWork ||
      !canDelete ||
      deleting ||
      !window.confirm(`'${currentWork.title}' 작품을 삭제할까요?`)
    )
      return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteClassroomWork(session.token, currentWork.workId);
      const remaining = works.filter(
        ({ workId }) => workId !== currentWork.workId,
      );
      setWorks(remaining);
      setIndex(Math.max(0, Math.min(index, remaining.length - 1)));
      setDetail(null);
      setZoom(0);
      if (remaining.length === 0) setStatus("empty");
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "작품을 삭제하지 못했어요.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="fountain-hall" data-testid="fountain-hall">
      <FountainHallHeader
        work={selected}
        onNew={onAssemble}
        edit={edit}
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
      {selected && (
        <FountainHallViewer
          detail={currentWork}
          zoom={zoom}
          onZoom={setZoom}
          onMove={move}
          onDelete={canDelete ? () => void deleteWork() : undefined}
          deleting={deleting}
          deleteError={deleteError}
        />
      )}
    </section>
  );
}
