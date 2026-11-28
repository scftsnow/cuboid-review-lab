import { useCallback, useEffect, useRef, useState } from "react";
import { TOPICS } from "../lesson/topics";
import * as progress from "../progress/store";
import {
  applyWorkshopQuizReward,
  type WorkshopRewardResult,
} from "../progress/workshopRewardInventory";
import { WorkshopRewardNotice } from "./WorkshopRewardNotice";
import { WorkshopClassification } from "./WorkshopClassification";
import { WorkshopParts } from "./WorkshopParts";
import { WorkshopSolidView } from "./WorkshopSolidView";
import { WorkshopNavigation, WorkshopWorkbench } from "./WorkshopWorkbench";
import type { VillageWorld } from "./villageScene";
import "./workshopPractice.css";

const topic = TOPICS.SOLID;
const classifyQuiz = topic.quizzes[0];
const countQuiz = topic.quizzes[1];
const steps = [topic.firstStepId, classifyQuiz.stepId, countQuiz.stepId];
const labels = ["두 도형 살펴보기", "새 도형 분류하기", "구성 요소 찾아 세기"];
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
  const lastIndex = steps.length - 1;
  const unlocked = firstUnpassed
    ? steps.indexOf(firstUnpassed.stepId)
    : lastIndex;
  const savedIndex =
    saved.stepId === "solid-parts"
      ? lastIndex
      : Math.max(0, steps.indexOf(saved.stepId));
  const index = Math.min(savedIndex, unlocked);
  return {
    index,
    resumeFinalResult:
      results?.[countQuiz.id]?.awaitingAck === true &&
      savedCorrect(countQuiz.id),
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
  const [complete, setComplete] = useState(resume.complete);
  const [rewardReady, setRewardReady] = useState(!resume.complete);
  const [status, setStatus] = useState<string | null>(null);
  const [toolTarget, setToolTarget] = useState<HTMLDivElement | null>(null);
  const restoredRewards = useRef(new Set<string>());
  const moveTo = useCallback((next: number) => {
    progress.setStep(topic.id, steps[next]);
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
    setRewardReady(true);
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

  function finishParts() {
    if (!savedCorrect(countQuiz.id) || progress.getNotice()) {
      progress.submit({
        quizId: countQuiz.id,
        stepId: countQuiz.stepId,
        correct: true,
      });
    }
    if (!acknowledgeSaved(countQuiz.id) || !grantSaved(countQuiz.id).ok)
      return false;
    setComplete(true);
    return true;
  }

  if (complete)
    return rewardReady ? (
      <WorkshopRewardNotice
        topicId={topic.id}
        model={model}
        title={topic.titleKo}
        onClose={onClose}
      />
    ) : null;

  return (
    <WorkshopWorkbench
      label={topic.titleKo}
      title={`${topic.titleKo} · ${index + 1}/${steps.length}`}
      onClose={onClose}
      visual={<div className="workbench-tools" ref={setToolTarget} />}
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
        <WorkshopParts
          model={model}
          resumeFinalResult={resume.resumeFinalResult}
          onComplete={finishParts}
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
