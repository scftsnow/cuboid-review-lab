import { useEffect, useRef, useState, type FormEvent } from "react";
import { getNotice, selectProgressMember } from "../progress/store";
import { isValidProgressMemberId } from "../progress/progressStorageKey";
import { VillageScreen } from "../village/VillageScreen";
import { AvatarPicker } from "./AvatarPicker";
import { AvatarPreview } from "./AvatarPreview";
import type { AvatarId } from "./avatarChoices";
import { enterClassroom, findClassroom } from "./classroomClient";
import {
  loadClassroomEntry,
  saveClassroomEntry,
} from "./classroomEntryStorage";
import {
  CLASSROOM_NAME_LIMIT,
  classroomNameLength,
  type ClassroomRole,
  type ClassroomSession,
} from "./classroomContract";
import { StudentProgressPublisher } from "./StudentProgressPublisher";
import { TeacherProgress } from "./TeacherProgress";
import "./classroom.css";

type Step = "closed" | "classroom" | "avatar";

export function selectProgressMemberBeforeRender(
  session: ClassroomSession | undefined,
  role: ClassroomRole,
): void {
  if (role !== "student" || !session) {
    selectProgressMember(null);
    return;
  }
  if (!isValidProgressMemberId(session.id)) {
    throw new Error("학급 세션을 확인하지 못했어요.");
  }
  selectProgressMember(session.id);
}

export function ClassroomEntry({ role }: { role: ClassroomRole }) {
  const teacher = role === "teacher";
  const [saved] = useState(() => loadClassroomEntry(role));
  const [step, setStep] = useState<Step>("closed");
  const [className, setClassName] = useState(saved?.className ?? "");
  const [name, setName] = useState(saved?.name ?? "");
  const [avatarId, setAvatarId] = useState<AvatarId>(saved?.avatarId ?? "hero");
  const [session, setSession] = useState<ClassroomSession>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [progressNotice, setProgressNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const choosing = step === "avatar";

  useEffect(() => {
    if (step === "closed") return;
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  }, [step]);

  function back() {
    if (busy) return;
    setError("");
    setStep(choosing ? "classroom" : "closed");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!choosing) {
        const classNameInput = className.trim();
        if (!classNameInput) throw new Error("학급 이름을 입력해 주세요.");
        if (classroomNameLength(classNameInput) > CLASSROOM_NAME_LIMIT)
          throw new Error(
            `학급 이름은 ${CLASSROOM_NAME_LIMIT}자까지 입력할 수 있어요.`,
          );
        const classroom = teacher
          ? { className: classNameInput }
          : await findClassroom(classNameInput);
        setClassName(classroom.className);
        setStep("avatar");
        return;
      }
      const nameInput = name.trim();
      if (!nameInput) throw new Error("이름을 입력해 주세요.");
      if (classroomNameLength(nameInput) > CLASSROOM_NAME_LIMIT)
        throw new Error(
          `이름은 ${CLASSROOM_NAME_LIMIT}자까지 입력할 수 있어요.`,
        );
      const next = await enterClassroom(
        role,
        className,
        { name: nameInput, avatarId },
        saved?.token,
      );
      selectProgressMemberBeforeRender(next, role);
      setSaveFailed(!saveClassroomEntry(next));
      setProgressNotice(getNotice());
      setSession(next);
      setStep("closed");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "학급에 연결하지 못했어요.",
      );
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header>
      <div>
        {choosing ? <p>{className}</p> : null}
        <h2 id="classroom-dialog-title">
          {choosing ? "캐릭터 선택" : teacher ? "학급 만들기" : "학급 입장"}
        </h2>
      </div>
      <button
        type="button"
        aria-label={choosing ? "이전" : "닫기"}
        disabled={busy}
        onClick={back}
      >
        {choosing ? "←" : "×"}
      </button>
    </header>
  );
  const action = (
    <>
      {error ? (
        <p className="classroom-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="classroom-submit" disabled={busy}>
        {busy ? "연결 중…" : choosing ? "선택" : "다음"}
      </button>
    </>
  );

  return (
    <>
      <VillageScreen
        session={session}
        onRequestStart={() => setStep("classroom")}
      />
      {session?.role === "teacher" ? (
        <TeacherProgress session={session} />
      ) : null}
      {session?.role === "student" ? (
        <StudentProgressPublisher session={session} />
      ) : null}
      {saveFailed ? (
        <p className="classroom-storage-notice" role="status">
          입장 정보를 브라우저에 저장하지 못했어요.
        </p>
      ) : null}
      {progressNotice ? (
        <p className="classroom-storage-notice" role="status">
          {progressNotice}
        </p>
      ) : null}
      {step !== "closed" ? (
        <dialog
          ref={dialog}
          className={`classroom-card ${choosing ? "classroom-card--avatar" : ""}`}
          aria-labelledby="classroom-dialog-title"
          onCancel={(event) => {
            event.preventDefault();
            back();
          }}
        >
          <form
            className={choosing ? "classroom-avatar-form" : undefined}
            onSubmit={(event) => void submit(event)}
          >
            {choosing ? (
              <>
                <AvatarPreview avatarId={avatarId} />
                <section className="classroom-avatar-controls">
                  {header}
                  <label>
                    이름
                    <input
                      name="playerName"
                      required
                      title={`최대 ${CLASSROOM_NAME_LIMIT}자`}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </label>
                  <AvatarPicker selected={avatarId} onSelect={setAvatarId} />
                  {action}
                </section>
              </>
            ) : (
              <>
                {header}
                <label>
                  학급 이름
                  <input
                    name="className"
                    required
                    title={`최대 ${CLASSROOM_NAME_LIMIT}자`}
                    value={className}
                    onChange={(event) => setClassName(event.target.value)}
                    placeholder={
                      teacher
                        ? "예. 5학년 2반"
                        : "선생님께서 알려주신 학급 이름"
                    }
                  />
                </label>
                {action}
              </>
            )}
          </form>
        </dialog>
      ) : null}
    </>
  );
}
