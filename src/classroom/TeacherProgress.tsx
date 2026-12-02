import { useEffect, useRef, useState } from "react";
import type { ClassroomSession } from "./classroomContract";
import { readClassroomProgress } from "./classroomClient";
import { TeacherClassroomAdmin } from "./TeacherClassroomAdmin";
import type {
  StudentProgressRow,
  WorkshopProgress,
} from "./classroomProgressContract";
import { getWorkshopStepLabel } from "./classroomProgressProjection";
import { TOPICS, TOPIC_ORDER, requiredQuizIds } from "../lesson/topics";
import "./teacherProgress.css";

type ProgressStatus = "학습 전" | "진행 중" | "완료";

function workshopStatus(workshop: WorkshopProgress): ProgressStatus {
  const total = requiredQuizIds(workshop.topicId).length;
  const confirmed = workshop.confirmedQuizIds.length;
  if (total > 0 && confirmed >= total) {
    return "완료";
  }
  if (workshop.stepId !== null || confirmed > 0) {
    return "진행 중";
  }
  return "학습 전";
}

function completedWorkshopCount(row: StudentProgressRow): number {
  return row.workshops.filter((workshop) => workshopStatus(workshop) === "완료")
    .length;
}

function WorkshopDetails({ row }: { row: StudentProgressRow }) {
  return (
    <details>
      <summary>세부 단계 보기</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">공방</th>
            <th scope="col">현재 단계</th>
            <th scope="col">진행 상태</th>
          </tr>
        </thead>
        <tbody>
          {TOPIC_ORDER.map((topicId) => {
            const workshop = row.workshops.find(
              (candidate) => candidate.topicId === topicId,
            );
            if (workshop === undefined) {
              return null;
            }
            const total = requiredQuizIds(topicId).length;
            const confirmed = workshop.confirmedQuizIds.length;
            const status = workshopStatus(workshop);
            const step =
              workshop.stepId === null
                ? "학습 전"
                : getWorkshopStepLabel(workshop.stepId);
            return (
              <tr key={topicId}>
                <td>{TOPICS[topicId].titleKo}</td>
                <td>{step}</td>
                <td>{`${status} · 확인 ${confirmed}/${total}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}

function StudentRow({ row }: { row: StudentProgressRow }) {
  const completed = completedWorkshopCount(row);
  return (
    <li>
      <h3>{row.name}</h3>
      <p>{`완료한 공방 ${completed}/${TOPIC_ORDER.length}`}</p>
      <progress
        value={completed}
        max={TOPIC_ORDER.length}
        aria-label={`${row.name} 완료 공방 수`}
      />
      <WorkshopDetails row={row} />
    </li>
  );
}

export function TeacherProgress({ session }: { session: ClassroomSession }) {
  const isTeacher = session.role === "teacher";
  const [open, setOpen] = useState(false);
  const [students, setStudents] = useState<StudentProgressRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const handleStudentKicked = (memberId: string) => {
    setStudents((current) =>
      current.filter((student) => student.id !== memberId),
    );
    setReloadKey((current) => current + 1);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    }
    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !isTeacher) {
      controllerRef.current?.abort();
      controllerRef.current = null;
      return;
    }

    let cancelled = false;
    const load = async (showLoading: boolean) => {
      if (controllerRef.current !== null) {
        return;
      }
      const controller = new AbortController();
      controllerRef.current = controller;
      if (showLoading) {
        setLoading(true);
      }
      setError(null);
      try {
        const response = await readClassroomProgress(
          session.token,
          controller.signal,
        );
        if (cancelled || controller.signal.aborted) {
          return;
        }
        setStudents(response.students);
        setLoaded(true);
      } catch {
        if (!cancelled && !controller.signal.aborted) {
          setError("학생 진행도를 불러오지 못했어요. 다시 시도해 주세요.");
        }
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
        if (!cancelled && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void load(true);
    const timer = window.setInterval(() => void load(false), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [open, isTeacher, reloadKey, session.token]);

  if (!isTeacher) {
    return null;
  }

  return (
    <>
      <button
        className="teacher-progress-trigger"
        type="button"
        onClick={() => setOpen(true)}
      >
        학생 진행도
      </button>
      <dialog
        aria-labelledby="teacher-progress-title"
        className="teacher-progress-dialog"
        onClose={() => setOpen(false)}
        ref={dialogRef}
      >
        <header>
          <h2 id="teacher-progress-title">학생 진행도</h2>
          <button type="button" onClick={() => dialogRef.current?.close()}>
            닫기
          </button>
        </header>
        <TeacherClassroomAdmin
          session={session}
          students={students}
          onStudentKicked={handleStudentKicked}
          open={open}
        />
        {loading && !loaded ? (
          <p role="status">학생 진행도를 불러오는 중이에요.</p>
        ) : null}
        {error !== null ? (
          <>
            <p role="alert">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((current) => current + 1)}
            >
              다시 시도
            </button>
          </>
        ) : null}
        {loaded && students.length === 0 ? (
          <p role="status">같은 학급에 학생이 아직 없어요.</p>
        ) : null}
        {students.length > 0 ? (
          <ul>
            {students.map((row) => (
              <StudentRow key={row.id} row={row} />
            ))}
          </ul>
        ) : null}
      </dialog>
    </>
  );
}
