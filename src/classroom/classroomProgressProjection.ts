import { TOPICS, TOPIC_ORDER, requiredQuizIds } from "../lesson/topics";
import type { PersistedState } from "../progress/progressSnapshot";
import type { WorkshopProgress } from "./classroomProgressContract";

const STEP_LABELS_KO: Readonly<Record<string, string>> = {
  "solid-intro": "직육면체와 정육면체 살펴보기",
  "solid-classify": "직육면체와 정육면체 구분하기",
  "solid-parts": "면, 모서리, 꼭짓점 찾아 세기",
  "solid-count": "면, 모서리, 꼭짓점 찾아 세기",
  "sketch-view": "겨냥도 보기",
  "sketch-predict": "겨냥도 예측하기",
  "sketch-fix": "잘못 그린 모서리 찾기",
  "sketch-partial": "겨냥도 일부 그리기",
  "sketch-full": "빠진 모서리 그리기",
  "faces-base": "밑면 정하기",
  "faces-find": "맞는 면 찾기",
  "faces-relations": "면의 관계 살펴보기",
  "faces-select": "마주 보는 면 고르기",
  "net-c-observe": "정육면체 전개도 살펴보기",
  "net-c-predict": "정육면체 전개도 접기 예측하기",
  "net-c-correspond": "정육면체 면과 칸 대응시키기",
  "net-c-fix": "정육면체 전개도 수정하기",
  "net-c-complete": "정육면체 전개도 완성하기",
  "net-c-build": "정육면체 만들기",
  "net-r-observe": "직육면체 전개도 살펴보기",
  "net-r-predict": "직육면체 전개도 접기 예측하기",
  "net-r-correspond": "직육면체 면과 칸 대응시키기",
  "net-r-fix": "직육면체 전개도 수정하기",
  "net-r-complete": "직육면체 전개도 완성하기",
  "net-r-build": "직육면체 만들기",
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
