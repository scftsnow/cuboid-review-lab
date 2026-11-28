import type { TopicSpec } from "../lesson/TopicPlayer";
import {
  FACES_WORKSHOP_STEP_LABELS,
  TOPICS,
  type TopicId,
} from "../lesson/topics";
import { isAcknowledgedCorrect } from "../progress/progressSnapshot";
import { getState, getTopicSummary } from "../progress/store";

export type WorkshopTopicId = Exclude<TopicId, "SOLID">;

export const sketchFindStep = "sketch-fix";
export const sketchDrawStep = "sketch-full";
const sketchFindQuiz = TOPICS.SKETCH.quizzes[0].id;
export const sketchDrawQuiz = TOPICS.SKETCH.quizzes[1].id;

const netHeadings = [
  "전개도 접고 펼치기",
  "전개도 구분하기",
  "접었을 때 만나는 부분 찾기",
  "전개도 완성하기",
] as const;
const workshopSteps: Record<
  WorkshopTopicId,
  readonly { id: string; label: string }[]
> = {
  SKETCH: [
    { id: "sketch-view", label: "겨냥도 살펴보기" },
    { id: sketchFindStep, label: "잘못 그린 모서리 찾기" },
    { id: sketchDrawStep, label: "빠진 모서리 그리기" },
  ],
  FACES: [
    { id: "faces-base", label: FACES_WORKSHOP_STEP_LABELS["faces-base"] },
    { id: "faces-find", label: FACES_WORKSHOP_STEP_LABELS["faces-find"] },
    { id: "faces-select", label: FACES_WORKSHOP_STEP_LABELS["faces-select"] },
  ],
  "NET-C": [
    { id: "net-c-observe", label: netHeadings[0] },
    { id: "net-c-predict", label: netHeadings[1] },
    { id: "net-c-correspond", label: netHeadings[2] },
    { id: "net-c-build", label: netHeadings[3] },
  ],
  "NET-R": [
    { id: "net-r-observe", label: netHeadings[0] },
    { id: "net-r-predict", label: netHeadings[1] },
    { id: "net-r-correspond", label: netHeadings[2] },
    { id: "net-r-build", label: netHeadings[3] },
  ],
};
const legacyWorkshopSteps: Readonly<Record<string, string>> = {
  "faces-relations": "faces-select",
  "net-c-fix": "net-c-correspond",
  "net-c-complete": "net-c-predict",
  "net-r-fix": "net-r-correspond",
  "net-r-complete": "net-r-predict",
};

function workshopStepQuizIds(
  topicId: WorkshopTopicId,
): Readonly<Record<string, string>> {
  const topic = TOPICS[topicId];
  if (topicId === "SKETCH") {
    return {
      [sketchFindStep]: sketchFindQuiz,
      [sketchDrawStep]: sketchDrawQuiz,
    };
  }
  if (topicId === "FACES") {
    return Object.fromEntries(
      topic.quizzes.map((quiz) => [quiz.stepId, quiz.id]),
    );
  }
  const prefix = topicId === "NET-C" ? "net-c" : "net-r";
  const partial = topic.quizzes.find((quiz) => quiz.kind === "net-partial");
  const full = topic.quizzes.find((quiz) => quiz.kind === "net-full");
  return partial && full
    ? {
        [`${prefix}-predict`]: partial.id,
        [`${prefix}-build`]: full.id,
      }
    : {};
}

export function correctWorkshopQuizzes(topicId: WorkshopTopicId) {
  const results = getState().topicStates[topicId]?.results;
  return TOPICS[topicId].quizzes
    .filter(({ id }) => isAcknowledgedCorrect(results?.[id]))
    .map(({ id }) => id);
}

export function makeWorkshopTopicSpec(topicId: WorkshopTopicId): TopicSpec {
  const topic = TOPICS[topicId];
  const stepQuizIds = workshopStepQuizIds(topicId);
  return {
    id: topic.id,
    requiredQuizIds: topic.quizzes.map((quiz) => quiz.id),
    stepQuizIds,
    steps: workshopSteps[topicId].map(({ id, label }) => ({
      id,
      label,
      quizId: stepQuizIds[id],
    })),
  };
}

export function workshopResumeStep(topicId: WorkshopTopicId): string {
  const savedStepId = getTopicSummary(topicId).stepId;
  const stepId = legacyWorkshopSteps[savedStepId] ?? savedStepId;
  if (topicId !== "SKETCH" || stepId === TOPICS.SKETCH.firstStepId)
    return stepId;
  const findPassed = isAcknowledgedCorrect(
    getState().topicStates.SKETCH?.results[sketchFindQuiz],
  );
  return findPassed && stepId !== sketchFindStep
    ? sketchDrawStep
    : sketchFindStep;
}
