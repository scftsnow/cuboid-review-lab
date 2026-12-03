import type { PersistedState } from "./progressSnapshot";
import { WORKSHOP_REWARD_RULES } from "./workshopRewardRules";

export function completedWorkshopIds(
  state: PersistedState,
  rewardIds: readonly string[],
) {
  const rewards = new Set(rewardIds);
  return WORKSHOP_REWARD_RULES.filter(
    ({ topicId, requiredQuizIds, parts }) =>
      parts.every(({ id }) => rewards.has(id)) &&
      requiredQuizIds.every(
        (id) =>
          state.topicStates[topicId]?.results[id]?.firstAcknowledged === true,
      ),
  ).map(({ topicId }) => topicId);
}
