import { TOPICS, TOPIC_ORDER, type TopicId } from "../lesson/topics";
import type { BoxDimensions } from "./workshopParts";

export type RewardPartSeed = {
  id: string;
  dimensions: BoxDimensions;
};

export type WorkshopRewardRule = {
  topicId: TopicId;
  order: 1 | 2 | 3 | 4 | 5;
  requiredQuizIds: readonly string[];
  parts: readonly RewardPartSeed[];
};

function seed(
  id: string,
  width: number,
  height: number,
  depth: number,
): RewardPartSeed {
  return Object.freeze({
    id,
    dimensions: Object.freeze({ width, height, depth }),
  });
}

const REWARD_SEEDS: Readonly<Record<TopicId, readonly RewardPartSeed[]>> = {
  SOLID: Object.freeze([
    seed("boxcraft-fountain-part-1", 2, 2, 2),
    seed("boxcraft-fountain-part-8", 2, 3, 2),
  ]),
  SKETCH: Object.freeze([
    seed("boxcraft-fountain-part-2", 3, 2, 2),
    seed("boxcraft-fountain-part-9", 3, 1, 3),
  ]),
  FACES: Object.freeze([
    seed("boxcraft-fountain-part-3", 3, 3, 2),
    seed("boxcraft-fountain-part-10", 2, 2, 4),
  ]),
  "NET-C": Object.freeze([
    seed("boxcraft-fountain-part-4", 2, 2, 2),
    seed("boxcraft-fountain-part-5", 3, 3, 3),
  ]),
  "NET-R": Object.freeze([
    seed("boxcraft-fountain-part-6", 3, 2, 2),
    seed("boxcraft-fountain-part-7", 4, 2, 3),
  ]),
};

export const WORKSHOP_REWARD_RULES: readonly WorkshopRewardRule[] =
  Object.freeze(
    TOPIC_ORDER.map((topicId) =>
      Object.freeze({
        topicId,
        order: TOPICS[topicId].order,
        requiredQuizIds: Object.freeze(
          TOPICS[topicId].quizzes.map((quiz) => quiz.id),
        ),
        parts: REWARD_SEEDS[topicId],
      }),
    ),
  );

export const ALL_REWARD_IDS: readonly string[] = Object.freeze(
  WORKSHOP_REWARD_RULES.flatMap((rule) => rule.parts.map((part) => part.id)),
);

// A v1 ledger may contain the original single reward from these workshops.
const LEGACY_REWARD_PREDECESSORS: Readonly<Record<string, string>> =
  Object.freeze({
    "boxcraft-fountain-part-8": "boxcraft-fountain-part-1",
    "boxcraft-fountain-part-9": "boxcraft-fountain-part-2",
    "boxcraft-fountain-part-10": "boxcraft-fountain-part-3",
  });

export function ownedRewardIds(storedIds: readonly unknown[]): string[] {
  return ALL_REWARD_IDS.filter(
    (id) =>
      storedIds.includes(id) ||
      (Object.hasOwn(LEGACY_REWARD_PREDECESSORS, id) &&
        storedIds.includes(LEGACY_REWARD_PREDECESSORS[id])),
  );
}

export function findRewardRuleByTopic(
  topicId: string,
): WorkshopRewardRule | null {
  return WORKSHOP_REWARD_RULES.find((rule) => rule.topicId === topicId) ?? null;
}

export function findRewardRuleByQuizId(
  quizId: string,
): WorkshopRewardRule | null {
  return (
    WORKSHOP_REWARD_RULES.find((rule) =>
      rule.requiredQuizIds.some((required) => required === quizId),
    ) ?? null
  );
}

export function findRewardPartSeed(rewardId: string): RewardPartSeed | null {
  for (const rule of WORKSHOP_REWARD_RULES) {
    const part = rule.parts.find((candidate) => candidate.id === rewardId);
    if (part !== undefined) return part;
  }
  return null;
}
