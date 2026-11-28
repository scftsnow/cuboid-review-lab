import {
  FACES_WORKSHOP_STEP_LABELS,
  TOPICS,
  TOPIC_ORDER,
  requiredQuizIds,
} from "../lesson/topics";
import type { PersistedState } from "../progress/progressSnapshot";
import type { WorkshopProgress } from "./classroomProgressContract";

const NET_STEP_HEADINGS_KO = [
  "전개도 접고 펼치기",
  "전개도 구분하기",
  "접었을 때 만나는 부분 찾기",
  "전개도 완성하기",
] as const;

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
  "net-c-observe": NET_STEP_HEADINGS_KO[0],
  "net-c-predict": NET_STEP_HEADINGS_KO[1],
  "net-c-correspond": NET_STEP_HEADINGS_KO[2],
  "net-c-build": NET_STEP_HEADINGS_KO[3],
  "net-r-observe": NET_STEP_HEADINGS_KO[0],
  "net-r-predict": NET_STEP_HEADINGS_KO[1],
  "net-r-correspond": NET_STEP_HEADINGS_KO[2],
  "net-r-build": NET_STEP_HEADINGS_KO[3],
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

export function projectWorkshopProgress(
  state: PersistedState,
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
