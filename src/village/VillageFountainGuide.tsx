import { TOPICS, TOPIC_ORDER, type TopicId } from "../lesson/topics";
import {
  ALL_REWARD_IDS,
  WORKSHOP_REWARD_RULES,
} from "../progress/workshopRewardRules";

export type FountainApproach = { kind: "fountain" } | null;

export type FountainGuidance = {
  ready: boolean;
  near: boolean;
  action: "assembly" | "hall" | null;
  label: string | null;
};

type FountainGuidanceInput = {
  rewardCount: number;
  completedTopics: readonly TopicId[];
  acquiredRewardIds: readonly string[];
  approach: FountainApproach;
  viewerRole: "student" | "teacher" | "solo";
};

export const FOUNTAIN_REWARD_COUNT = ALL_REWARD_IDS.length;

export const FOUNTAIN_GUIDE_LABELS = Object.freeze({
  preparing: "공방에서 박스를 더 모으고 있어요.",
  ready: `박스 ${FOUNTAIN_REWARD_COUNT}개를 모두 모았어요. 분수대로 가 보세요.`,
  assembly: "분수대에서 조립을 시작할 수 있어요.",
  hall: "분수대에서 같은 학급 작품을 볼 수 있어요.",
});

function hasAllRewards(acquiredRewardIds: readonly string[]): boolean {
  const acquired = new Set(
    acquiredRewardIds.filter((id) => ALL_REWARD_IDS.includes(id)),
  );
  return ALL_REWARD_IDS.every((id) => acquired.has(id));
}

function hasConsistentCount(input: FountainGuidanceInput): boolean {
  return (
    Number.isInteger(input.rewardCount) &&
    input.rewardCount >= 0 &&
    input.rewardCount === input.acquiredRewardIds.length
  );
}

function nextWorkshopLabel(acquiredRewardIds: readonly string[]): string {
  const acquired = new Set(
    acquiredRewardIds.filter((id) => ALL_REWARD_IDS.includes(id)),
  );
  const rule = WORKSHOP_REWARD_RULES.find((candidate) =>
    candidate.parts.some((part) => !acquired.has(part.id)),
  );
  if (rule === undefined) return FOUNTAIN_GUIDE_LABELS.preparing;
  return `${rule.order}번 공방 · ${TOPICS[rule.topicId].titleKo} · 박스를 더 모으고 있어요.`;
}

function hasValidReward(acquiredRewardIds: readonly string[]): boolean {
  return acquiredRewardIds.some((id) => ALL_REWARD_IDS.includes(id));
}

export function readFountainGuidance(
  input: FountainGuidanceInput,
): FountainGuidance {
  const near = input.approach?.kind === "fountain";
  const consistent = hasConsistentCount(input);
  const cleared = TOPIC_ORDER.filter((id) =>
    input.completedTopics.includes(id),
  ).length;
  const ready =
    consistent &&
    cleared === TOPIC_ORDER.length &&
    hasAllRewards(input.acquiredRewardIds);
  const inClass =
    input.viewerRole === "student" || input.viewerRole === "teacher";

  const action =
    near && consistent && inClass
      ? ready && input.viewerRole === "student"
        ? "assembly"
        : "hall"
      : null;

  let label: string | null = null;
  if (consistent && inClass) {
    if (near) {
      label =
        action === "assembly"
          ? FOUNTAIN_GUIDE_LABELS.assembly
          : input.viewerRole === "student"
            ? `공방 ${cleared}/${TOPIC_ORDER.length} 완료 · 모든 공방을 완료하면 작품을 만들 수 있어요.`
            : FOUNTAIN_GUIDE_LABELS.hall;
    } else if (ready) {
      label = FOUNTAIN_GUIDE_LABELS.ready;
    } else if (
      input.viewerRole === "student" &&
      hasValidReward(input.acquiredRewardIds)
    ) {
      label = nextWorkshopLabel(input.acquiredRewardIds);
    }
  }

  return { ready, near, action, label };
}
