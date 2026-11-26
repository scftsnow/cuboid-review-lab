import { ALL_REWARD_IDS } from "../progress/workshopRewardRules";

export type FountainApproach = { kind: "fountain" } | null;

export type FountainGuidance = {
  ready: boolean;
  near: boolean;
  action: "assembly" | "hall" | null;
  label: string | null;
};

export type FountainGuidanceInput = {
  rewardCount: number;
  acquiredRewardIds: readonly string[];
  approach: FountainApproach;
  viewerRole: "student" | "teacher" | "solo";
};

export const FOUNTAIN_GUIDE_LABELS = Object.freeze({
  preparing: "공방에서 파츠를 더 모으고 있어요.",
  ready: "일곱 파츠를 모두 모았어요. 분수대로 가 보세요.",
  assembly: "분수대에서 조립을 시작할 수 있어요.",
  hall: "분수대에서 같은 학급 작품을 볼 수 있어요.",
});

const REQUIRED_REWARD_COUNT = 7;

function hasAllRewards(acquiredRewardIds: readonly string[]): boolean {
  if (ALL_REWARD_IDS.length !== REQUIRED_REWARD_COUNT) return false;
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

export function readFountainGuidance(
  input: FountainGuidanceInput,
): FountainGuidance {
  const near = input.approach?.kind === "fountain";
  const consistent = hasConsistentCount(input);
  const ready = consistent && hasAllRewards(input.acquiredRewardIds);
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
          : FOUNTAIN_GUIDE_LABELS.hall;
    } else if (ready) {
      label = FOUNTAIN_GUIDE_LABELS.ready;
    } else if (input.viewerRole === "student" && input.rewardCount > 0) {
      label = FOUNTAIN_GUIDE_LABELS.preparing;
    }
  }

  return { ready, near, action, label };
}
