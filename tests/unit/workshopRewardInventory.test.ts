import { afterEach, describe, expect, it, vi } from "vitest";
import { TOPICS, TOPIC_ORDER, type TopicId } from "../../src/lesson/topics";
import {
  ALL_REWARD_IDS,
  findRewardRuleByTopic,
} from "../../src/progress/workshopRewardRules";
import {
  isWorkshopPart,
  type WorkshopPart,
} from "../../src/progress/workshopParts";

type ProgressModule = typeof import("../../src/progress/store");
type RewardsModule =
  typeof import("../../src/progress/workshopRewardInventory");

class FakeStorage {
  private readonly values = new Map<string, string>();
  setItemCalls = 0;
  failNextSetItem = false;

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.setItemCalls += 1;
    if (this.failNextSetItem) {
      this.failNextSetItem = false;
      throw new Error("write blocked");
    }
    this.values.set(key, value);
  }
}

let storage: FakeStorage;

async function setup(): Promise<{
  progress: ProgressModule;
  rewards: RewardsModule;
}> {
  vi.resetModules();
  storage = new FakeStorage();
  vi.stubGlobal("localStorage", storage);
  const progress = await import("../../src/progress/store");
  const rewards = await import("../../src/progress/workshopRewardInventory");
  return { progress, rewards };
}

function ruleFor(topicId: TopicId) {
  const rule = findRewardRuleByTopic(topicId);
  if (rule === null) throw new Error("missing reward rule");
  return rule;
}

function rewardIdsFor(topicId: TopicId): readonly string[] {
  return ruleFor(topicId).parts.map((part) => part.id);
}

function requirePart(parts: readonly WorkshopPart[], id: string): WorkshopPart {
  const part = parts.find((candidate) => candidate.id === id);
  if (part === undefined) throw new Error("missing reward part");
  return part;
}

async function grantAllWorkshops(rewards: RewardsModule): Promise<void> {
  for (const topicId of TOPIC_ORDER) {
    const quizzes = TOPICS[topicId].quizzes;
    const expected = rewardIdsFor(topicId);
    for (const [index, quiz] of quizzes.entries()) {
      const before = storage.setItemCalls;
      const result = rewards.applyWorkshopQuizReward({
        topicId,
        quizId: quiz.id,
        correct: true,
      });
      if (index === quizzes.length - 1) {
        expect(result.ok).toBe(true);
        expect(result.status).toBe("granted");
        expect(result.grantedRewardIds).toEqual(expected);
        expect(storage.setItemCalls - before).toBe(1);
      } else {
        expect(result.status).toBe("success-empty");
        expect(result.grantedRewardIds).toEqual([]);
        expect(storage.setItemCalls - before).toBe(0);
      }
    }
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("workshop reward inventory", () => {
  it("grants two boxes per workshop and guards duplicate rewards", async () => {
    const { progress, rewards } = await setup();
    progress.selectProgressMember("m-1");
    await grantAllWorkshops(rewards);

    expect(TOPIC_ORDER.map((topicId) => rewardIdsFor(topicId).length)).toEqual([
      2, 2, 2, 2, 2,
    ]);
    const ledger = rewards.readWorkshopRewardLedger();
    expect(ledger.memberId).toBe("m-1");
    expect(ledger.rewardIds).toEqual(ALL_REWARD_IDS);
    expect(ledger.count).toBe(10);
    expect(ledger.parts.map((part) => part.id)).toEqual(ALL_REWARD_IDS);
    expect(ledger.parts.every(isWorkshopPart)).toBe(true);
    expect(rewards.getWorkshopRewardCount()).toBe(10);

    const before = storage.setItemCalls;
    const repeated = rewards.applyWorkshopQuizReward({
      topicId: "SOLID",
      quizId: "solid-classify-check",
      correct: true,
    });
    expect(repeated.ok).toBe(true);
    expect(["already-granted", "success-empty"]).toContain(repeated.status);
    expect(repeated.grantedRewardIds).toEqual([]);
    expect(storage.setItemCalls).toBe(before);
    expect(rewards.getWorkshopRewardCount()).toBe(10);
  });

  it("returns success-empty or invalid quiz without writes", async () => {
    const { progress, rewards } = await setup();
    progress.selectProgressMember("m-1");

    const beforeIncorrect = storage.setItemCalls;
    const incorrect = rewards.applyWorkshopQuizReward({
      topicId: "NET-R",
      quizId: "net-r-full-check",
      correct: false,
    });
    expect(incorrect).toEqual({
      ok: true,
      status: "success-empty",
      grantedRewardIds: [],
      error: null,
    });
    expect(storage.setItemCalls).toBe(beforeIncorrect);

    const beforeInvalid = storage.setItemCalls;
    const invalid = rewards.applyWorkshopQuizReward({
      topicId: "SOLID",
      quizId: "missing-check",
      correct: true,
    });
    expect(invalid).toEqual({
      ok: false,
      status: "INVALID_QUIZ_ID",
      grantedRewardIds: [],
      error: "INVALID_QUIZ_ID",
    });
    expect(storage.setItemCalls).toBe(beforeInvalid);
    expect(rewards.readWorkshopRewardLedger()).toEqual({
      memberId: "m-1",
      rewardIds: [],
      parts: [],
      count: 0,
    });
  });

  it("reports a failed write and grants the two boxes on retry", async () => {
    const { progress, rewards } = await setup();
    progress.selectProgressMember("m-1");
    for (const quizId of ruleFor("SOLID").requiredQuizIds) {
      progress.submit({ quizId, correct: true });
      progress.acknowledgeFeedback(quizId);
    }
    const quizId = ruleFor("SOLID").requiredQuizIds[1];

    storage.failNextSetItem = true;
    const failed = rewards.applyWorkshopQuizReward({
      topicId: "SOLID",
      quizId,
      correct: true,
    });
    expect(failed).toEqual({
      ok: false,
      status: "WORKSHOP_REWARDS_WRITE_FAILED",
      grantedRewardIds: [],
      error: "WORKSHOP_REWARDS_WRITE_FAILED",
    });
    expect(rewards.getWorkshopRewardCount()).toBe(0);

    const beforeRetry = storage.setItemCalls;
    const retried = rewards.applyWorkshopQuizReward({
      topicId: "SOLID",
      quizId,
      correct: true,
    });
    expect(retried.ok).toBe(true);
    expect(retried.status).toBe("granted");
    expect(retried.grantedRewardIds).toEqual(rewardIdsFor("SOLID"));
    expect(storage.setItemCalls - beforeRetry).toBe(1);
    expect(rewards.getWorkshopRewardCount()).toBe(2);
  });

  it("restores decorated parts for m-1 while m-2 stays empty", async () => {
    const { progress, rewards } = await setup();
    progress.selectProgressMember("m-1");
    await grantAllWorkshops(rewards);
    const rewardIds = rewards.readWorkshopRewardLedger().rewardIds;
    const targetId = rewardIds[4];
    const base = requirePart(
      rewards.readWorkshopRewardLedger().parts,
      targetId,
    );
    const decorated: WorkshopPart = {
      ...base,
      faces: {
        top: {
          color: "#123456",
          strokes: [
            {
              color: "#abcdef",
              points: [
                { x: 0.25, y: 0.5 },
                { x: 0.75, y: 0.5 },
              ],
            },
          ],
        },
      },
    };
    expect(rewards.updateWorkshopRewardPart(decorated).ok).toBe(true);

    const before = storage.setItemCalls;
    progress.selectProgressMember("m-2");
    expect(rewards.readWorkshopRewardLedger()).toEqual({
      memberId: "m-2",
      rewardIds: [],
      parts: [],
      count: 0,
    });

    progress.selectProgressMember("m-1");
    const restored = rewards.readWorkshopRewardLedger();
    expect(rewards.readWorkshopRewardLedger()).toEqual(restored);
    expect(restored.count).toBe(10);
    expect(restored.rewardIds).toEqual(rewardIds);
    expect(requirePart(restored.parts, targetId)).toEqual(decorated);
    expect(storage.setItemCalls).toBe(before);
  });
});
