import type { TopicSpec } from "../lesson/TopicPlayer";
import {
  FACES_WORKSHOP_STEP_LABELS,
  TOPICS,
  type TopicId,
} from "../lesson/topics";
import { isAcknowledgedCorrect } from "../progress/progressSnapshot";
import { getState, getTopicSummary } from "../progress/store";

export type WorkshopTopicId = Exclude<TopicId, "SOLID">;

const netSteps = [
  "전개도 살펴보기",
  "접히는 모양 예상하기",
  "같은 면과 모서리 찾기",
  "전개도 고치기",
  "빠진 면 채우기",
  "전개도 만들기",
];
const headings: Record<WorkshopTopicId, readonly string[]> = {
  SKETCH: ["겨냥도 살펴보기", "잘못 그린 모서리 찾기", "빠진 모서리 그리기"],
  FACES: [
    FACES_WORKSHOP_STEP_LABELS["faces-base"],
    FACES_WORKSHOP_STEP_LABELS["faces-find"],
    FACES_WORKSHOP_STEP_LABELS["faces-relations"],
    FACES_WORKSHOP_STEP_LABELS["faces-select"],
  ],
  "NET-C": netSteps,
  "NET-R": netSteps,
};

export const sketchFindStep = "sketch-fix";
export const sketchDrawStep = "sketch-full";
const sketchFindQuiz = TOPICS.SKETCH.quizzes[0].id;
export const sketchDrawQuiz = TOPICS.SKETCH.quizzes[1].id;

export function correctWorkshopQuizzes(topicId: WorkshopTopicId) {
  const results = getState().topicStates[topicId]?.results;
  return TOPICS[topicId].quizzes
    .filter(({ id }) => isAcknowledgedCorrect(results?.[id]))
    .map(({ id }) => id);
}

export function makeWorkshopTopicSpec(topicId: WorkshopTopicId): TopicSpec {
  const topic = TOPICS[topicId];
  const sketch = topicId === "SKETCH";
  const stepIds = sketch
    ? [topic.firstStepId, sketchFindStep, sketchDrawStep]
    : topic.stepIds;
  const stepQuizIds: Record<string, string> = sketch
    ? { [sketchFindStep]: sketchFindQuiz, [sketchDrawStep]: sketchDrawQuiz }
    : Object.fromEntries(topic.quizzes.map((quiz) => [quiz.stepId, quiz.id]));
  return {
    id: topic.id,
    requiredQuizIds: topic.quizzes.map((quiz) => quiz.id),
    stepQuizIds,
    steps: stepIds.map((id, index) => ({
      id,
      label: headings[topicId][index],
      quizId: stepQuizIds[id],
    })),
  };
}

export function workshopResumeStep(topicId: WorkshopTopicId): string {
  const { stepId } = getTopicSummary(topicId);
  if (topicId !== "SKETCH" || stepId === TOPICS.SKETCH.firstStepId)
    return stepId;
  const findPassed = isAcknowledgedCorrect(
    getState().topicStates.SKETCH?.results[sketchFindQuiz],
  );
  return findPassed && stepId !== sketchFindStep
    ? sketchDrawStep
    : sketchFindStep;
}
