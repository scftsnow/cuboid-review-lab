import { useCallback, useState } from "react";
import Feedback, { type QuizFeedbackResult } from "../lesson/Feedback";
import SolidLesson, { type SolidLessonResult } from "../lesson/SolidLesson";
import type { SolidLessonViewProps } from "../lesson/SolidLessonView";
import { TOPICS } from "../lesson/topics";
import * as progress from "../progress/store";
import { WorkshopBuild } from "./WorkshopBuild";
import { WorkshopSolidView } from "./WorkshopSolidView";
import type { VillageWorld } from "./villageScene";
import "./workbench.css";

const topic = TOPICS.SOLID;
const labels = [
  "두 도형 살펴보기",
  "새 도형 분류하기",
  "구성 요소 알아보기",
  "구성 요소 찾아 세기",
];

function pendingFor(stepId: string): QuizFeedbackResult | null {
  const quizId = topic.quizzes.find((quiz) => quiz.stepId === stepId)?.id;
  if (!quizId) return null;
  const record = progress.getState().topicStates.SOLID?.results[quizId];
  if (!record?.awaitingAck) return null;
  const correct = record.lastResult.outcome === "correct";
  const hints = record.lastResult.reasons.filter(
    (reason) => !/^[A-Z0-9_]+$/.test(reason),
  );
  return { quizId, correct, hints };
}

export function WorkshopActivity({
  model,
  onClose,
}: {
  model: VillageWorld["model"];
  onClose: () => void;
}) {
  const [resume] = useState(() => progress.getTopicSummary(topic.id));
  const [index, setIndex] = useState(() =>
    Math.max(0, topic.stepIds.indexOf(resume.stepId)),
  );
  const [pending, setPending] = useState(() => pendingFor(resume.stepId));
  const [complete, setComplete] = useState(resume.complete && !pending);
  const [revision, setRevision] = useState(0);
  const stepId = topic.stepIds[index] ?? topic.firstStepId;
  const quizId = topic.quizzes.find((quiz) => quiz.stepId === stepId)?.id;
  const renderView = useCallback(
    (view: SolidLessonViewProps) => (
      <WorkshopSolidView {...view} model={model} />
    ),
    [model],
  );

  function moveTo(next: number) {
    progress.setStep(topic.id, topic.stepIds[next]);
    setIndex(next);
  }

  function submit(result: SolidLessonResult) {
    if (quizId !== result.quizId) return;
    const hints = result.hint ? [result.hint] : [];
    progress.submit({
      quizId,
      stepId,
      correct: result.correct,
      reasonCodes: hints,
    });
    setPending({ quizId, correct: result.correct, hints });
  }

  function confirm() {
    if (!pending) return;
    progress.acknowledgeFeedback(pending.quizId);
    setPending(null);
    if (index === topic.stepIds.length - 1) setComplete(true);
    else moveTo(index + 1);
  }

  function retry() {
    setPending(null);
    setRevision((value) => value + 1);
  }

  if (complete) return <WorkshopBuild model={model} onClose={onClose} />;

  return (
    <>
      <span className="workbench-gesture">도형을 밀어서 돌리기</span>
      <aside
        className="workbench-panel"
        aria-label={topic.titleKo}
        inert={pending !== null}
      >
        <header>
          <p>
            {topic.titleKo} · {index + 1}/{topic.stepIds.length}
          </p>
          <button type="button" aria-label="작업대 닫기" onClick={onClose}>
            ×
          </button>
        </header>
        <h2>{labels[index]}</h2>
        <SolidLesson
          key={`${stepId}-${revision}`}
          topicId={topic.id}
          stepId={stepId}
          quizId={quizId}
          onSubmit={submit}
          renderView={renderView}
        />
        {!quizId ? (
          <button
            type="button"
            className="workbench-primary"
            onClick={() => moveTo(index + 1)}
          >
            다음 활동
          </button>
        ) : null}
        {progress.getNotice() ? (
          <p role="status">{progress.getNotice()}</p>
        ) : null}
      </aside>
      {pending ? (
        <div className="workbench-curtain">
          <Feedback
            quizId={pending.quizId}
            result={pending}
            onRetry={retry}
            onAcknowledge={confirm}
            onContinue={() => undefined}
            continueLabelKo="확인"
          />
        </div>
      ) : null}
    </>
  );
}
