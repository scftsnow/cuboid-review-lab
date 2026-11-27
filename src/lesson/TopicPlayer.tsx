import { createElement, useEffect, useState, type ReactNode } from "react";
import {
  ErrorScreen,
  TopicActivityView,
  type Notice,
  type TopicStepView,
} from "./TopicActivityView";
import Feedback, { type QuizFeedbackResult } from "./Feedback";
import type { StudyDisplay } from "../scene/studyDisplay";
import {
  normalizeSteps,
  type NormalStep,
  type TopicSpec,
  type TopicStepInput,
} from "./topicSteps";
import { findTopic } from "./topics";
export type { TopicSpec, TopicStepInput };
// prettier-ignore
export type LessonSubmission = { quizId: string; correct: boolean; reason?: string; hint?: string; netLayout?: unknown; [key: string]: unknown };
// prettier-ignore
export type StoreResult = void | boolean | { ok?: boolean; message?: string };
// prettier-ignore
export type PendingResult = { quizId?: string; awaitingAck?: boolean; correct?: boolean; outcome?: string; reasons?: readonly string[]; reason?: string; hint?: string; netLayout?: unknown; lastResult?: { outcome?: string; reasons?: readonly string[] }; result?: { outcome?: string; reasons?: readonly string[] }; [key: string]: unknown };
// prettier-ignore
export type ProgressStore = {
  setStep(topicId: string, stepId: string): StoreResult;
  submit(result: LessonSubmission): StoreResult;
  acknowledgeFeedback(quizId: string): StoreResult;
  getPendingResult?(topicId: string, quizId: string): PendingResult | null;
  getTopicSummary?(topicId: string): { complete?: boolean; completed?: boolean }; getAcknowledgedQuizIds?(topicId: string): readonly string[];
  isComplete?(topicId: string): boolean;
  getNotice?(): string | null;
};
// prettier-ignore
export type LessonProps = { topicId: string; stepId: string; quizId?: string; onSubmit(result: LessonSubmission): void; onBackToMap?: () => void; visualTarget?: HTMLElement | null; toolTarget?: HTMLElement | null; studyDisplay?: StudyDisplay; onPracticeComplete?: () => void };
// prettier-ignore
export type LessonRegistry = Readonly<Record<string, (props: LessonProps) => ReactNode>>;
// prettier-ignore
export type TopicPlayerProps = { topicId: string; resumeStepId?: string | null; topicSpec: TopicSpec | null; store: ProgressStore | null; lessons: LessonRegistry | null; onReturnToMap: () => void; visualTarget?: HTMLElement | null; toolTarget?: HTMLElement | null; studyDisplay?: StudyDisplay; explainQuiz?: (quizId: string) => string; renderStep?: (view: TopicStepView) => ReactNode };
// prettier-ignore
type PendingView = QuizFeedbackResult & { netLayout?: unknown };

// prettier-ignore
const SAVE_NOTICE: Notice = { code: "STORE_UNAVAILABLE", message: "저장에 실패했습니다. 지금 화면에서 계속할 수 있습니다. 다시 시도해 주세요." };
// prettier-ignore
const CATALOG_NOTICE: Notice = { code: "TOPIC_CATALOG_MISSING", message: "주제 자료를 찾을 수 없습니다." };
// prettier-ignore
const STEP_NOTICE: Notice = { code: "STEP_ID_MISMATCH", message: "저장된 단계를 찾을 수 없습니다." };
// prettier-ignore
const STORE_NOTICE: Notice = { code: "STORE_UNAVAILABLE", message: "저장 기능을 사용할 수 없습니다." };
// prettier-ignore
const CALLBACK_NOTICE: Notice = { code: "CALLBACK_MISSING", message: "화면 연결이 없습니다." };
// prettier-ignore
const QUIZ_NOTICE: Notice = { code: "QUIZ_ID_MISMATCH", message: "이 주제의 필수 문제가 아닙니다." };

// prettier-ignore
function readAcknowledged(topicId: string, store: ProgressStore | null, required: readonly string[]): string[] {
  try {
    const summary = store?.getTopicSummary?.(topicId);
    if (summary?.complete === true || summary?.completed === true || store?.isComplete?.(topicId) === true) return [...required];
    const ids = store?.getAcknowledgedQuizIds?.(topicId);
    if (ids) return required.filter((quizId) => ids.includes(quizId));
  } catch { return []; }
  return [];
}

// prettier-ignore
function toFeedback(result: PendingResult, alreadyAcknowledged: boolean): PendingView {
  const inner = result.lastResult ?? result.result ?? result;
  const reasons = Array.isArray(inner.reasons) ? inner.reasons.filter((value): value is string => typeof value === "string" && value.length > 0) : [];
  const extra = [result.reason, result.hint].filter((value): value is string => typeof value === "string" && value.length > 0);
  const correct = typeof result.correct === "boolean" ? result.correct : inner.outcome === "correct";
  return { quizId: result.quizId ?? "", correct, hints: [...new Set([...reasons, ...extra])].filter((line) => !/^[A-Z0-9_]+(?:,\s*[A-Z0-9_]+)*$/.test(line.trim())), displayLines: alreadyAcknowledged ? ["새 제출 결과를 확인해 주세요."] : undefined, exhibitUpdated: result.correct === true && result.netLayout !== undefined };
}

// prettier-ignore
function readPending(topicId: string, quizId: string | undefined, store: ProgressStore | null, acknowledged: readonly string[]): PendingView | null {
  if (!quizId || typeof store?.getPendingResult !== "function") return null;
  try {
    const raw = store.getPendingResult(topicId, quizId);
    if (!raw || raw.awaitingAck !== true) return null;
    return toFeedback({ ...raw, quizId }, acknowledged.includes(quizId));
  } catch {
    return null;
  }
}

// prettier-ignore
function findLesson(lessons: LessonRegistry, topicId: string, step: NormalStep) {
  const keys = [topicId + ":" + step.id, step.quizId ?? step.id, step.id, topicId, topicId.toLowerCase()];
  for (const key of keys) {
    const lesson = lessons[key];
    if (typeof lesson === "function") return lesson;
  }
  return null;
}

export function TopicPlayer({
  topicId,
  resumeStepId,
  topicSpec,
  store,
  lessons,
  onReturnToMap,
  visualTarget,
  toolTarget,
  studyDisplay,
  explainQuiz,
  renderStep,
}: TopicPlayerProps) {
  const topic = findTopic(topicId);
  const steps = topicSpec ? normalizeSteps(topicSpec) : [];
  const required = topicSpec?.requiredQuizIds ?? [];
  // prettier-ignore
  const [stepIndex, setStepIndex] = useState(() => { const found = steps.findIndex((step) => step.id === resumeStepId); return found >= 0 ? found : 0; });
  // prettier-ignore
  const [initialAcknowledged] = useState<string[]>(() => readAcknowledged(topicId, store, required));
  const [acknowledged, setAcknowledged] = useState(initialAcknowledged);
  const resumedQuizId =
    steps.find((step) => step.id === resumeStepId)?.quizId ?? steps[0]?.quizId;
  // prettier-ignore
  const [pending, setPending] = useState<PendingView | null>(() => readPending(topicId, resumedQuizId, store, initialAcknowledged));
  const [retryKey, setRetryKey] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  // prettier-ignore
  const safeIndex = Math.min(Math.max(stepIndex, 0), Math.max(0, steps.length - 1));
  const step = steps[safeIndex];

  // prettier-ignore
  function runStore(action: () => StoreResult): boolean {
    try {
      const result = action();
      const failed = result === false || (result && typeof result === "object" && result.ok === false);
      const reported = typeof store?.getNotice === "function" ? store.getNotice() : null;
      if (reported) setNotice({ code: "STORE_UNAVAILABLE", message: reported });
      else setNotice(failed ? SAVE_NOTICE : null);
      return !failed;
    } catch {
      setNotice(SAVE_NOTICE);
      return false;
    }
  }

  // prettier-ignore
  useEffect(() => {
    if (!step || !topic || !topicSpec || steps.length === 0 || required.length === 0) return;
    if (resumeStepId && !steps.some((item) => item.id === resumeStepId)) return;
    if (!store || typeof store.setStep !== "function") return;
    runStore(() => store!.setStep(topicId, step.id));
  }, [topicId, step?.id]);

  if (!topic || !topicSpec || steps.length === 0 || required.length === 0) {
    return createElement(ErrorScreen, {
      notice: CATALOG_NOTICE,
      onReturnToMap,
    });
  }
  if (resumeStepId && !steps.some((item) => item.id === resumeStepId)) {
    return createElement(ErrorScreen, { notice: STEP_NOTICE, onReturnToMap });
  }
  if (
    !store ||
    typeof store.setStep !== "function" ||
    typeof store.submit !== "function" ||
    typeof store.acknowledgeFeedback !== "function"
  ) {
    return createElement(ErrorScreen, { notice: STORE_NOTICE, onReturnToMap });
  }
  if (!lessons || typeof onReturnToMap !== "function") {
    return createElement(ErrorScreen, { notice: CALLBACK_NOTICE });
  }
  const stepLabel = step.label === step.id ? null : step.label;
  const canonicalTopicId = topic.id;
  // prettier-ignore
  const complete = required.every((quizId) => acknowledged.includes(quizId) || initialAcknowledged.includes(quizId));
  const Lesson = findLesson(lessons, topicId, step);

  // prettier-ignore
  function goTo(index: number): boolean {
    const targetIndex = Math.max(0, Math.min(index, steps.length - 1));
    if (targetIndex === safeIndex) return true;
    setStepIndex(targetIndex);
    setPending(null);
    return true;
  }

  // prettier-ignore
  function handleSubmit(result: LessonSubmission) {
    const quizId = result?.quizId ?? step.quizId;
    if (!quizId || !required.includes(quizId)) {
      setNotice(QUIZ_NOTICE);
      return;
    }
    const submission: LessonSubmission = { ...result, quizId, topicId: canonicalTopicId, stepId: step.id };
    if ((!renderStep || submission.correct) && !runStore(() => store!.submit(submission))) return;
    setPending(toFeedback(submission, acknowledged.includes(quizId)));
  }

  // prettier-ignore
  function handleAcknowledge(quizId?: string): boolean {
    if (!pending) return false;
    if (quizId && quizId !== pending.quizId) {
      setNotice(QUIZ_NOTICE);
      return false;
    }
    if (!runStore(() => store!.acknowledgeFeedback(pending.quizId))) return false;
    setAcknowledged((current) => current.includes(pending.quizId) ? current : [...current, pending.quizId]);
    setPending(null);
    setRetryKey((value) => value + 1);
    if (renderStep || !complete || !acknowledged.includes(pending.quizId)) goTo(safeIndex + 1);
    return true;
  }

  function handleRetry() {
    setPending(null);
    if (!renderStep) setRetryKey((value) => value + 1);
    setNotice(null);
  }

  function handleMapReturn() {
    if (pending && !handleAcknowledge()) return;
    onReturnToMap();
  }

  // prettier-ignore
  const completion = complete && (!renderStep || safeIndex === steps.length - 1) ? createElement("section", { role: "status", "aria-label": renderStep ? "공방 학습 완료" : "완료 블록", "data-testid": "topic-complete", "data-reason": pending && acknowledged.includes(pending.quizId) ? "PREVIOUS_BLOCK_RETAINED" : undefined, "data-celebration": required.some((quizId) => !initialAcknowledged.includes(quizId)) ? "complete" : undefined },
      createElement("h3", null, renderStep ? "공방 학습을 마쳤어요" : "완료 블록"),
      renderStep ? null : createElement("p", null, "필수 결과를 모두 확인했습니다.")) : null;
  // prettier-ignore
  const activity = !pending || renderStep ? createElement("section", { "aria-label": "활동", "data-step-id": step.id },
    step.description ? createElement("p", null, step.description) : null,
    Lesson ? createElement(Lesson, { topicId, stepId: step.id, quizId: step.quizId, onSubmit: handleSubmit, visualTarget, toolTarget, studyDisplay, onPracticeComplete: renderStep && !step.quizId ? () => goTo(safeIndex + 1) : undefined, key: (step.quizId ?? step.id) + "-" + retryKey })
      : createElement("p", null, step.kind === "quiz" ? "조작 후 제출해 주세요." : "내용을 확인하고 다음 단계로 넘어가세요."),
    !renderStep && !step.quizId ? createElement("button", { type: "button", onClick: () => goTo(safeIndex + 1) }, "다음 단계") : null) : null;
  // prettier-ignore
  const feedback = pending ? createElement(Feedback, { quizId: pending.quizId, result: pending, acknowledged: false, onRetry: !renderStep || !pending.correct ? handleRetry : undefined, onAcknowledge: handleAcknowledge, onContinue: !renderStep || pending.correct ? () => undefined : undefined, continueLabelKo: renderStep ? "확인" : undefined, explanationKo: explainQuiz?.(pending.quizId), onReturnToMap: renderStep ? undefined : onReturnToMap }) : null;
  const status = notice ? (
    <p role="alert" data-code={notice.code}>
      {notice.message}
    </p>
  ) : null;
  // prettier-ignore
  return <TopicActivityView topicId={topicId} title={topic.titleKo} stepId={step.id} stepLabel={stepLabel}
    position={safeIndex + 1} total={steps.length} completion={completion}
    status={status} activity={activity} feedback={feedback} renderStep={renderStep}
    previous={safeIndex > 0 ? () => goTo(safeIndex - 1) : undefined}
    next={(!step.quizId || acknowledged.includes(step.quizId)) && safeIndex < steps.length - 1 ? () => goTo(safeIndex + 1) : undefined}
    onReturn={handleMapReturn} />;
}
export default TopicPlayer;
