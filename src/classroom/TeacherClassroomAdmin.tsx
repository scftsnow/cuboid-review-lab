import { useEffect, useState } from "react";
import {
  CLASSROOM_ADMIN_ROUTES,
  type ClassroomAdminResponses,
} from "./classroomAdminContract";
import type { ClassroomSession } from "./classroomContract";
import { saveClassroomEntry } from "./classroomEntryStorage";
import type { StudentProgressRow } from "./classroomProgressContract";
import { listClassroomWorks } from "./classroomClient";

type ClassroomWork = { id: string; title: string; author: string };
type Props = {
  session: ClassroomSession;
  students: StudentProgressRow[];
  onStudentKicked: (memberId: string) => void;
  open?: boolean;
};

async function postAdmin<T>(route: string, payload: object): Promise<T> {
  const response = await fetch(`/api/classroom/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    redirect: "error",
  });
  const value: unknown = await response.json();
  if (!response.ok) {
    const message =
      typeof value === "object" &&
      value !== null &&
      typeof (value as Record<string, unknown>).message === "string"
        ? (value as { message: string }).message
        : "요청을 처리하지 못했어요.";
    throw new Error(message);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("서버 응답을 확인할 수 없어요.");
  }
  return value as T;
}

function parseWorks(value: unknown): ClassroomWork[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): ClassroomWork[] => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return [];
    }
    const work = item as Record<string, unknown>;
    const id = work.workId ?? work.id;
    const author = work.author ?? work.authorName;
    if (
      typeof id !== "string" ||
      typeof work.title !== "string" ||
      typeof author !== "string"
    )
      return [];
    return [{ id, title: work.title, author }];
  });
}

export function TeacherClassroomAdmin({
  session,
  students,
  onStudentKicked,
  open = true,
}: Props) {
  const [className, setClassName] = useState(session.className);
  const [draftName, setDraftName] = useState(session.className);
  const [works, setWorks] = useState<ClassroomWork[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setClassName(session.className);
    setDraftName(session.className);
  }, [session.id, session.className]);

  useEffect(() => {
    if (!open || session.role !== "teacher") return;
    let active = true;
    setFeedback("");
    void listClassroomWorks(session.token)
      .then((result) => {
        const rows = (result as unknown as { works?: unknown }).works;
        if (active) setWorks(parseWorks(rows));
      })
      .catch(() => {
        if (active) setFeedback("학급 작품을 불러오지 못했어요.");
      });
    return () => {
      active = false;
    };
  }, [open, session.id, session.role, session.token]);

  if (session.role !== "teacher") return null;

  async function renameClassroom() {
    const nextName = draftName.trim();
    if (!nextName) {
      setFeedback("학급 이름을 입력해 주세요.");
      return;
    }
    setBusy("rename");
    setFeedback("");
    try {
      const result = await postAdmin<ClassroomAdminResponses["rename"]>(
        CLASSROOM_ADMIN_ROUTES.rename,
        { token: session.token, className: nextName },
      );
      if (typeof result.className !== "string" || !result.className.trim()) {
        throw new Error("학급 이름 응답이 올바르지 않아요.");
      }
      const updatedSession = { ...session, className: result.className };
      setClassName(result.className);
      setDraftName(result.className);
      if (!saveClassroomEntry(updatedSession)) {
        setFeedback("서버 이름은 변경했지만 이 기기에 저장하지 못했어요.");
        return;
      }
      setFeedback("학급 이름을 변경했어요.");
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "이름을 변경하지 못했어요.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function deleteWork(work: ClassroomWork) {
    if (!window.confirm(`'${work.title}' 작품을 삭제할까요?`)) return;
    setBusy(`work:${work.id}`);
    setFeedback("");
    try {
      const result = await postAdmin<ClassroomAdminResponses["deleteWork"]>(
        CLASSROOM_ADMIN_ROUTES.deleteWork,
        { token: session.token, workId: work.id },
      );
      if (result.deleted !== true)
        throw new Error("작품 삭제를 확인하지 못했어요.");
      setWorks((current) => current.filter((item) => item.id !== work.id));
      setFeedback("작품을 삭제했어요.");
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "작품을 삭제하지 못했어요.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function kickStudent(student: StudentProgressRow) {
    if (!window.confirm(`${student.name} 학생을 강퇴할까요?`)) return;
    setBusy(`student:${student.id}`);
    setFeedback("");
    try {
      const result = await postAdmin<ClassroomAdminResponses["kickStudent"]>(
        CLASSROOM_ADMIN_ROUTES.kickStudent,
        { token: session.token, memberId: student.id },
      );
      if (result.kicked !== true)
        throw new Error("학생 강퇴를 확인하지 못했어요.");
      onStudentKicked(student.id);
      setFeedback(`${student.name} 학생을 강퇴했어요.`);
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "학생을 강퇴하지 못했어요.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="classroom-admin-heading">
      <h2 id="classroom-admin-heading">학급 관리</h2>
      <p>현재 학급: {className}</p>
      <label>
        학급 이름
        <input
          aria-label="학급 이름"
          value={draftName}
          onChange={(event) => setDraftName(event.currentTarget.value)}
          disabled={busy !== null}
        />
      </label>
      <button
        type="button"
        onClick={() => void renameClassroom()}
        disabled={busy !== null}
      >
        이름 변경
      </button>
      <h3>학급 작품</h3>
      {works.map((work) => (
        <article key={work.id}>
          <p>
            {work.title} · {work.author}
          </p>
          <button
            type="button"
            aria-label={`작품 삭제 ${work.title}`}
            onClick={() => void deleteWork(work)}
            disabled={busy !== null}
          >
            작품 삭제
          </button>
        </article>
      ))}
      <h3>학생</h3>
      {students.map((student) => (
        <article key={student.id}>
          <span>{student.name}</span>
          <button
            type="button"
            aria-label={`강퇴 ${student.name}`}
            onClick={() => void kickStudent(student)}
            disabled={busy !== null}
          >
            강퇴
          </button>
        </article>
      ))}
      <p role="status" aria-live="polite">
        {feedback}
      </p>
    </section>
  );
}
