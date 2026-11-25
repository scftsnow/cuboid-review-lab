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

function restoreActivity() {
  const saved = progress.getTopicSummary(topic.id);
  const results = progress.getState().topicStates.SOLID?.results;
  const firstUnpassed = topic.quizzes.find(({ id }) => {
    const record = results?.[id];
    return (
      record?.lastResult.outcome !== "correct" ||
      !record.firstAcknowledged ||
      record.awaitingAck
    );
  });
  const lastIndex = topic.stepIds.length - 1;
  const unlocked = firstUnpassed
    ? topic.stepIds.indexOf(firstUnpassed.stepId)
    : lastIndex;
  const index = Math.min(topic.stepIds.indexOf(saved.stepId), unlocked);
  return {
    index,
    pending: pendingFor(topic.stepIds[index]),
    complete: index === lastIndex && !firstUnpassed,
  };
}

export function WorkshopActivity({
  model,
  onClose,
}: {
  model: VillageWorld["model"];
  onClose: () => void;
}) {
  const [resume] = useState(restoreActivity);
  const [index, setIndex] = useState(resume.index);
  const [pending, setPending] = useState(resume.pending);
  const [complete, setComplete] = useState(resume.complete);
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
    if (!pending?.correct) return;
    setPending(null);
    if (index === topic.stepIds.length - 1) setComplete(true);
    else moveTo(index + 1);
  }

  function retry() {
    setPending(null);
    setRevision((value) => value + 1);
  }

  if (complete)
    return (
      <WorkshopBuild
        model={model}
        onClose={onClose}
        onPrevious={() => setComplete(false)}
      />
    );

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
        <div className="workbench-navigation">
          {index > 0 ? (
            <button type="button" onClick={() => moveTo(index - 1)}>
              이전 단계
            </button>
          ) : null}
          {!quizId ? (
            <button
              type="button"
              className="workbench-primary"
              onClick={() => moveTo(index + 1)}
            >
              다음 활동
            </button>
          ) : null}
        </div>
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
            onAcknowledge={
              pending.correct ? progress.acknowledgeFeedback : null
            }
            onContinue={pending.correct ? confirm : null}
            continueLabelKo="확인"
          />
        </div>
      ) : null}
    </>
  );
}
