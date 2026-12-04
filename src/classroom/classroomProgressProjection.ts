import {
  FACES_WORKSHOP_STEP_LABELS,
  NET_WORKSHOP_STEPS,
  TOPICS,
  TOPIC_ORDER,
  type TopicId,
  requiredQuizIds,
} from "../lesson/topics";
import type { PersistedState } from "../progress/progressSnapshot";
import type { WorkshopProgress } from "./classroomProgressContract";

const CURRENT_STEP_LABELS_KO: Readonly<Record<string, string>> = {
  "solid-intro": "직육면체와 정육면체 살펴보기",
  "solid-classify": "직육면체와 정육면체 구분하기",
  "solid-parts": "면, 모서리, 꼭짓점 찾아 세기",
  "solid-count": "면, 모서리, 꼭짓점 찾아 세기",
  "sketch-view": "겨냥도 보기",
  "sketch-predict": "겨냥도 예측하기",
  "sketch-fix": "잘못 그린 모서리 찾기",
  "sketch-partial": "겨냥도 일부 그리기",
  "sketch-full": "빠진 모서리 그리기",
  ...FACES_WORKSHOP_STEP_LABELS,
  ...Object.fromEntries(
    ["net-c", "net-r"].flatMap((prefix) =>
      NET_WORKSHOP_STEPS.map(([step, label]) => [`${prefix}-${step}`, label]),
    ),
  ),
};

// Old saves resume at a current step, so display the current student label.
const LEGACY_STEP_LABELS_KO: Readonly<Record<string, string>> = {
  "faces-relations": FACES_WORKSHOP_STEP_LABELS["faces-select"],
  "net-c-fix": CURRENT_STEP_LABELS_KO["net-c-correspond"],
  "net-c-complete": CURRENT_STEP_LABELS_KO["net-c-predict"],
  "net-r-fix": CURRENT_STEP_LABELS_KO["net-r-correspond"],
  "net-r-complete": CURRENT_STEP_LABELS_KO["net-r-predict"],
};

const STEP_LABELS_KO: Readonly<Record<string, string>> = {
  ...CURRENT_STEP_LABELS_KO,
  ...LEGACY_STEP_LABELS_KO,
};

function netWorkshopStepIds(prefix: "net-c" | "net-r"): readonly string[] {
  return NET_WORKSHOP_STEPS.map(([step]) => `${prefix}-${step}`);
}

const VISIBLE_STEP_IDS: Readonly<Record<TopicId, readonly string[]>> = {
  SOLID: [
    TOPICS.SOLID.firstStepId,
    TOPICS.SOLID.quizzes[0].stepId,
    TOPICS.SOLID.quizzes[1].stepId,
  ],
  SKETCH: ["sketch-view", "sketch-fix", "sketch-full"],
  FACES: ["faces-base", "faces-find", "faces-select"],
  "NET-C": netWorkshopStepIds("net-c"),
  "NET-R": netWorkshopStepIds("net-r"),
};

const LEGACY_STEP_IDS: Readonly<Record<string, string>> = {
  "solid-parts": "solid-count",
  "sketch-predict": "sketch-fix",
  "sketch-partial": "sketch-full",
  "faces-relations": "faces-select",
  "net-c-fix": "net-c-correspond",
  "net-c-complete": "net-c-predict",
  "net-r-fix": "net-r-correspond",
  "net-r-complete": "net-r-predict",
};

export function projectWorkshopProgress(
  state: PersistedState,
  completedTopics: readonly TopicId[] = [],
): WorkshopProgress[] {
  return TOPIC_ORDER.map((topicId) => {
    const topicState = state.topicStates[topicId];
    const stepId =
      topicState !== undefined &&
      TOPICS[topicId].stepIds.includes(topicState.stepId)
        ? topicState.stepId
        : null;
    const results = topicState?.results ?? {};
    const confirmedQuizIds = requiredQuizIds(topicId).filter((quizId) => {
      if (completedTopics.includes(topicId)) return true;
      const record = results[quizId];
      return (
        record !== undefined &&
        record.lastResult.outcome === "correct" &&
        record.firstAcknowledged &&
        !record.awaitingAck
      );
    });

    return { topicId, stepId, confirmedQuizIds };
  });
}

export function getWorkshopStepLabel(stepId: string): string {
  return STEP_LABELS_KO[stepId] ?? "";
}

export function getWorkshopStepProgress(
  topicId: TopicId,
  stepId: string | null,
): { current: number; total: number } | null {
  if (stepId === null) return null;
  const visibleStepIds = VISIBLE_STEP_IDS[topicId];
  if (!visibleStepIds) return null;
  const currentStepId = LEGACY_STEP_IDS[stepId] ?? stepId;
  const current = visibleStepIds.indexOf(currentStepId) + 1;
  return current === 0 ? null : { current, total: visibleStepIds.length };
}
