import { useEffect, useState } from "react";
import { postClassroomAdmin } from "./classroomAdminClient";
import type { ClassroomSession } from "./classroomContract";
import { saveClassroomEntry } from "./classroomEntryStorage";

export function TeacherClassroomAdmin({
  session,
}: {
  session: ClassroomSession;
}) {
  const [className, setClassName] = useState(session.className);
  const [draftName, setDraftName] = useState(session.className);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setClassName(session.className);
    setDraftName(session.className);
  }, [session.id, session.className]);

  async function renameClassroom() {
    const nextName = draftName.trim();
    if (!nextName) {
      setFeedback("학급 이름을 입력해 주세요.");
      return;
    }
    setBusy("rename");
    setFeedback("");
    try {
      const result = await postClassroomAdmin("rename", {
        token: session.token,
        className: nextName,
      });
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
      <p role="status" aria-live="polite">
        {feedback}
      </p>
    </section>
  );
}
