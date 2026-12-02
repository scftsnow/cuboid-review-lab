import { useEffect, useRef, useState, type FormEvent } from "react";
import { getNotice, selectProgressMember } from "../progress/store";
import { isValidProgressMemberId } from "../progress/progressStorageKey";
import { VillageScreen } from "../village/VillageScreen";
import { AvatarPicker } from "./AvatarPicker";
import { AvatarPreview } from "./AvatarPreview";
import type { AvatarId } from "./avatarChoices";
// prettier-ignore
import { enterClassroom, findClassroom, requestTeacherShare, type TeacherShareResponse } from "./classroomClient";
import {
  prepareStudentConnection,
  type VerifiedStudentConnection,
} from "./classroomInviteClient";
import {
  loadClassroomEntry,
  saveClassroomEntry,
} from "./classroomEntryStorage";
import { setActiveStudentConnection } from "./classroomPresenceClient";
import {
  CLASSROOM_NAME_LIMIT,
  classroomNameLength,
  type ClassroomRole,
  type ClassroomSession,
} from "./classroomContract";
import { StudentProgressPublisher } from "./StudentProgressPublisher";
import { TeacherProgress } from "./TeacherProgress";
import { TeacherSharePanel } from "./TeacherSharePanel";
import "./classroom.css";

type Step = "closed" | "classroom" | "avatar";
const STARTING_SHARE: TeacherShareResponse = { state: "starting" };
const PAGES_STUDENT = new URL(
  "https://scftsnow.github.io/cuboid-review-lab/student/",
);

function isPublicStudentPage(role: ClassroomRole) {
  return (
    role === "student" &&
    globalThis.location?.origin === PAGES_STUDENT.origin &&
    globalThis.location.pathname === PAGES_STUDENT.pathname
  );
}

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
  const publicStudent = isPublicStudentPage(role);
  const [saved, setSaved] = useState(() =>
    publicStudent ? null : loadClassroomEntry(role),
  );
  const [studentTarget, setStudentTarget] =
    useState<VerifiedStudentConnection | null>(null);
  const [step, setStep] = useState<Step>("closed");
  const [className, setClassName] = useState(saved?.className ?? "");
  const [name, setName] = useState(saved?.name ?? "");
  const [avatarId, setAvatarId] = useState<AvatarId>(saved?.avatarId ?? "hero");
  const [session, setSession] = useState<ClassroomSession>();
  const [teacherShare, setTeacherShare] = useState(STARTING_SHARE);
  const [saveFailed, setSaveFailed] = useState(false);
  const [progressNotice, setProgressNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  // prettier-ignore
  const teacherShareToken = session?.role === "teacher" ? session.token : !session && teacher ? saved?.token : undefined;
  const choosing = step === "avatar";

  useEffect(() => {
    if (!publicStudent) return;
    let cancelled = false;
    setActiveStudentConnection(null);
    setError("");
    void (async () => {
      try {
        const target = await prepareStudentConnection(globalThis.location.hash);
        if (cancelled) return;
        setActiveStudentConnection(target);
        const classroom = await findClassroom("");
        if (cancelled) return;
        const entry = loadClassroomEntry("student", {
          installationId: target.installationId,
          classroomId: target.classroomId,
        });
        setStudentTarget(target);
        setSaved(entry);
        setClassName(classroom.className);
        setName(entry?.name ?? "");
        setAvatarId(entry?.avatarId ?? "hero");
        setStep("avatar");
      } catch (failure) {
        if (!cancelled) {
          setActiveStudentConnection(null);
          setError(
            failure instanceof Error
              ? failure.message
              : "초대 QR을 확인할 수 없어요.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicStudent]);

  useEffect(() => {
    if (step === "closed") return;
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  }, [step]);

  useEffect(() => {
    if (!teacherShareToken) return;
    let cancelled = false;
    setTeacherShare(STARTING_SHARE);
    void requestTeacherShare(teacherShareToken).then(
      (response) => !cancelled && setTeacherShare(response),
    );
    return () => {
      cancelled = true;
    };
  }, [teacherShareToken]);

  function back() {
    if (busy) return;
    setError("");
    setStep(choosing && !publicStudent ? "classroom" : "closed");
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
        saved
          ? { name: saved.name, avatarId: saved.avatarId }
          : { name: nameInput, avatarId },
        saved?.token,
        saved?.memberId,
      );
      if (
        publicStudent &&
        (next.role !== "student" || (saved && next.id !== saved.memberId))
      )
        throw new Error("CLASSROOM_FORBIDDEN");
      selectProgressMemberBeforeRender(next, role);
      setSaveFailed(
        !saveClassroomEntry(
          next,
          studentTarget
            ? {
                installationId: studentTarget.installationId,
                classroomId: studentTarget.classroomId,
              }
            : undefined,
        ),
      );
      setProgressNotice(getNotice());
      setSession(next);
      setStep("closed");
    } catch (failure) {
      if (publicStudent) {
        setActiveStudentConnection(null);
        setStudentTarget(null);
        setStep("closed");
      }
      setError(
        failure instanceof Error
          ? failure.message
          : "학급에 연결하지 못했어요.",
      );
    } finally {
      setBusy(false);
    }
  }

  // prettier-ignore
  const header = <header><div>{choosing ? <p>{className}</p> : null}<h2 id="classroom-dialog-title">{choosing ? "캐릭터 선택" : teacher ? "학급 만들기" : "학급 입장"}</h2></div><button type="button" aria-label={choosing ? "이전" : "닫기"} disabled={busy} onClick={back}>{choosing ? "←" : "×"}</button></header>;
  // prettier-ignore
  const submitLabel = busy ? "연결 중…" : publicStudent ? saved ? "이어하기" : "입장" : choosing ? "선택" : "다음";
  // prettier-ignore
  const action = <>{error ? <p className="classroom-error" role="alert">{error}</p> : null}<button type="submit" className="classroom-submit" disabled={busy}>{submitLabel}</button></>;

  // prettier-ignore
  return <>
    {(!publicStudent || session?.role === "student") && <VillageScreen session={session} onRequestStart={() => setStep(publicStudent ? "avatar" : "classroom")} />}
    {session?.role === "teacher" ? <TeacherProgress session={session} /> : null}
    {teacherShareToken ? <TeacherSharePanel response={teacherShare} /> : null}
    {session?.role === "student" ? <StudentProgressPublisher session={session} /> : null}
    {saveFailed && <p className="classroom-storage-notice" role="status">입장 정보를 브라우저에 저장하지 못했어요.</p>}
    {progressNotice && <p className="classroom-storage-notice" role="status">{progressNotice}</p>}
    {publicStudent && step === "closed" && <p role={error ? "alert" : "status"}>{error || (studentTarget ? `${className} 학급 초대를 확인했어요.` : "학생 초대를 확인하고 있어요. QR을 다시 스캔해 주세요.")}</p>}
    {step !== "closed" && <dialog ref={dialog} className={`classroom-card ${choosing ? "classroom-card--avatar" : ""}`} aria-labelledby="classroom-dialog-title" onCancel={(event) => { event.preventDefault(); back(); }}>
      <form className={choosing ? "classroom-avatar-form" : undefined} onSubmit={(event) => void submit(event)}>
        {choosing ? <>
          <AvatarPreview avatarId={avatarId} />
          <section className="classroom-avatar-controls">
            {header}
            <label>이름<input name="playerName" required title={`최대 ${CLASSROOM_NAME_LIMIT}자`} value={name} readOnly={publicStudent && saved !== null} onChange={(event) => setName(event.target.value)} /></label>
            {publicStudent && saved ? <p>저장된 같은 학생으로 이어갑니다.</p> : <AvatarPicker selected={avatarId} onSelect={setAvatarId} />}
            {publicStudent && saved && <button type="button" onClick={() => { setSaved(null); setName(""); setAvatarId("hero"); }}>다른 학생으로 입장</button>}
            {action}
          </section>
        </> : <>
          {header}
          <label>학급 이름<input name="className" required title={`최대 ${CLASSROOM_NAME_LIMIT}자`} value={className} onChange={(event) => setClassName(event.target.value)} placeholder={teacher ? "예. 5학년 2반" : "선생님께서 알려주신 학급 이름"} /></label>
          {action}
        </>}
      </form>
    </dialog>}
  </>;
}
