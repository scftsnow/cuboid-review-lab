import { useEffect, useRef, useState } from "react";
import type { ClassroomSession } from "./classroomContract";
import { readClassroomProgress } from "./classroomClient";
import { TeacherClassroomAdmin } from "./TeacherClassroomAdmin";
import type { StudentProgressRow } from "./classroomProgressContract";
import { TeacherStudentRow } from "./TeacherStudentRow";
import { postClassroomAdmin } from "./classroomAdminClient";
import "./teacherProgress.css";

export function TeacherProgress({ session }: { session: ClassroomSession }) {
  const isTeacher = session.role === "teacher";
  const [open, setOpen] = useState(false);
  const [students, setStudents] = useState<StudentProgressRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingKick, setPendingKick] = useState<string | null>(null);
  const [kickFeedback, setKickFeedback] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  async function kickStudent(student: StudentProgressRow) {
    if (pendingKick || !window.confirm(`${student.name} 학생을 강퇴할까요?`))
      return;
    setPendingKick(student.id);
    setKickFeedback(null);
    try {
      const result = await postClassroomAdmin("kickStudent", {
        token: session.token,
        memberId: student.id,
      });
      if (result?.kicked !== true)
        throw new Error("학생 강퇴를 확인하지 못했어요.");
      setStudents((current) => current.filter(({ id }) => id !== student.id));
      setReloadKey((current) => current + 1);
      setKickFeedback({ message: `${student.name} 학생을 강퇴했어요.` });
    } catch (error) {
      setKickFeedback({
        message:
          error instanceof Error ? error.message : "학생을 강퇴하지 못했어요.",
        error: true,
      });
    } finally {
      setPendingKick(null);
    }
  }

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
        <TeacherClassroomAdmin session={session} />
        {kickFeedback && (
          <p role={kickFeedback.error ? "alert" : "status"}>
            {kickFeedback.message}
          </p>
        )}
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
              <TeacherStudentRow
                key={row.id}
                row={row}
                kickDisabled={pendingKick !== null}
                onKick={() => void kickStudent(row)}
              />
            ))}
          </ul>
        ) : null}
      </dialog>
    </>
  );
}
