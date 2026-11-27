import { useCallback, useEffect, useRef, useState } from "react";
import Feedback, { type QuizFeedbackResult } from "../lesson/Feedback";
import { TOPICS } from "../lesson/topics";
import * as progress from "../progress/store";
import {
  applyWorkshopQuizReward,
  type WorkshopRewardResult,
} from "../progress/workshopRewardInventory";
import { findRewardRuleByTopic } from "../progress/workshopRewardRules";
import { WorkshopRewardNotice } from "./WorkshopRewardNotice";
import { WorkshopClassification } from "./WorkshopClassification";
import { WorkshopCount } from "./WorkshopCount";
import { WorkshopParts } from "./WorkshopParts";
import { WorkshopSolidView } from "./WorkshopSolidView";
import { WorkshopNavigation, WorkshopWorkbench } from "./WorkshopWorkbench";
import type { VillageWorld } from "./villageScene";
import "./workshopPractice.css";

const topic = TOPICS.SOLID;
const classifyQuiz = topic.quizzes[0];
const countQuiz = topic.quizzes[1];
const labels = [
  "두 도형 살펴보기",
  "새 도형 분류하기",
  "구성 요소 알아보기",
  "구성 요소 찾아 세기",
];
const retryMessage = "저장에 실패했습니다. 같은 확인을 다시 눌러 주세요.";

function savedCorrect(quizId: string): boolean {
  const record = progress.getState().topicStates.SOLID?.results[quizId];
  return record?.lastResult.outcome === "correct";
}

function acknowledgeSaved(quizId: string): boolean {
  progress.acknowledgeFeedback(quizId);
  const record = progress.getState().topicStates.SOLID?.results[quizId];
  return (
    record?.firstAcknowledged === true &&
    !record.awaitingAck &&
    !progress.getNotice()
  );
}

function grantSaved(quizId: string): WorkshopRewardResult {
  return applyWorkshopQuizReward({
    topicId: topic.id,
    quizId,
    correct: savedCorrect(quizId),
  });
}

function pendingCount(): QuizFeedbackResult | null {
  const record = progress.getState().topicStates.SOLID?.results[countQuiz.id];
  if (!record?.awaitingAck) return null;
  const hints = record.lastResult.reasons.filter(
    (reason) => !/^[A-Z0-9_]+$/.test(reason),
  );
  return { quizId: countQuiz.id, correct: savedCorrect(countQuiz.id), hints };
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
    pending: index === lastIndex ? pendingCount() : null,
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
  const [status, setStatus] = useState<string | null>(null);
  const [toolTarget, setToolTarget] = useState<HTMLDivElement | null>(null);
  const restoredRewards = useRef(new Set<string>());
  const moveTo = useCallback((next: number) => {
    progress.setStep(topic.id, topic.stepIds[next]);
    setIndex(next);
  }, []);

  useEffect(() => {
    for (const quiz of topic.quizzes) {
      if (restoredRewards.current.has(quiz.id)) continue;
      const record = progress.getState().topicStates.SOLID?.results[quiz.id];
      if (
        record?.firstAcknowledged !== true ||
        record.awaitingAck ||
        !savedCorrect(quiz.id)
      )
        continue;
      restoredRewards.current.add(quiz.id);
      if (!grantSaved(quiz.id).ok) setStatus(retryMessage);
    }
  }, []);

  const classifyComplete = useCallback(() => {
    progress.submit({
      quizId: classifyQuiz.id,
      stepId: classifyQuiz.stepId,
      correct: true,
    });
    if (!savedCorrect(classifyQuiz.id)) return;
    if (!acknowledgeSaved(classifyQuiz.id)) {
      setStatus(retryMessage);
      return;
    }
    if (!grantSaved(classifyQuiz.id).ok) {
      setStatus(retryMessage);
      return;
    }
    setStatus(null);
    moveTo(2);
  }, [moveTo]);

  const partsComplete = useCallback(() => moveTo(3), [moveTo]);

  const acknowledgeCount = useCallback(() => {
    if (!savedCorrect(countQuiz.id) || !acknowledgeSaved(countQuiz.id)) {
      setStatus(retryMessage);
      return false;
    }
    if (!grantSaved(countQuiz.id).ok) {
      setStatus(retryMessage);
      return false;
    }
    setStatus(null);
    return true;
  }, []);

  function submitCount(correct: boolean) {
    const hints = correct
      ? []
      : ["도형을 돌려 보며 면, 모서리, 꼭짓점 수를 다시 확인해 보세요."];
    progress.submit({
      quizId: countQuiz.id,
      stepId: countQuiz.stepId,
      correct,
      reasonCodes: hints,
    });
    setPending({ quizId: countQuiz.id, correct, hints });
  }

  function confirm() {
    if (!pending?.correct || !savedCorrect(countQuiz.id)) return;
    setPending(null);
    setComplete(true);
  }

  if (complete)
    return (
      <WorkshopRewardNotice
        title={topic.titleKo}
        count={findRewardRuleByTopic(topic.id)?.parts.length ?? 0}
        onClose={onClose}
      />
    );

  return (
    <WorkshopWorkbench
      label={topic.titleKo}
      title={`${topic.titleKo} · ${index + 1}/${topic.stepIds.length}`}
      onClose={onClose}
      visual={
        <div
          className="workbench-tools"
          ref={setToolTarget}
          inert={!!pending}
        />
      }
      feedback={
        pending ? (
          <>
            {status ? <p role="alert">{status}</p> : null}
            <Feedback
              quizId={pending.quizId}
              result={pending}
              onRetry={pending.correct ? null : () => setPending(null)}
              onAcknowledge={pending.correct ? acknowledgeCount : null}
              onContinue={pending.correct ? confirm : null}
              continueLabelKo="확인"
            />
          </>
        ) : null
      }
    >
      <h2>{labels[index]}</h2>
      {index === 0 ? (
        <WorkshopSolidView model={model} toolTarget={toolTarget} />
      ) : null}
      {index === 1 ? (
        <WorkshopClassification
          model={model}
          toolTarget={toolTarget}
          onComplete={classifyComplete}
        />
      ) : null}
      {index === 2 ? (
        <WorkshopParts model={model} onComplete={partsComplete} />
      ) : null}
      {index === 3 ? (
        <WorkshopCount
          model={model}
          toolTarget={toolTarget}
          onSubmit={submitCount}
        />
      ) : null}
      <WorkshopNavigation
        onPrevious={index > 0 ? () => moveTo(index - 1) : undefined}
        onNext={index === 0 ? () => moveTo(index + 1) : undefined}
      />
      {progress.getNotice() ? (
        <p role="status">{progress.getNotice()}</p>
      ) : null}
      {status ? <p role="alert">{status}</p> : null}
    </WorkshopWorkbench>
  );
}
