import { useEffect, type RefObject } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import { TOPIC_ORDER } from "../lesson/topics";
import { getState } from "../progress/store";
import { completedWorkshopIds } from "../progress/workshopCompletion";
import {
  readWorkshopRewardLedger,
  type WorkshopRewardLedger,
} from "../progress/workshopRewardInventory";
import { WORKSHOP_REWARD_RULES } from "../progress/workshopRewardRules";
import { readFountainGuidance } from "./VillageFountainGuide";
import type { VillageWorld, WorkshopApproach } from "./villageScene";

const TEACHER_REWARD_PARTS = Object.freeze(
  WORKSHOP_REWARD_RULES.flatMap((rule) =>
    rule.parts.map((part) =>
      Object.freeze({
        id: part.id,
        dimensions: Object.freeze({ ...part.dimensions }),
      }),
    ),
  ),
);

const TEACHER_REWARD_IDS = Object.freeze(
  TEACHER_REWARD_PARTS.map((part) => part.id),
);

function teacherRewardLedger(memberId: string): WorkshopRewardLedger {
  return Object.freeze({
    memberId,
    rewardIds: TEACHER_REWARD_IDS,
    parts: TEACHER_REWARD_PARTS,
    count: TEACHER_REWARD_IDS.length,
  });
}

export function useVillageGuide(
  world: RefObject<VillageWorld | null>,
  session: ClassroomSession | undefined,
  walking: boolean,
  approach: WorkshopApproach,
) {
  const teacher = session?.role === "teacher";
  const student = session?.role === "student";
  const rewards = teacher
    ? teacherRewardLedger(session.id)
    : readWorkshopRewardLedger(student ? session.id : undefined);
  const completed = teacher
    ? TOPIC_ORDER
    : completedWorkshopIds(getState(), rewards.rewardIds);
  const nextWorkshop = walking
    ? (TOPIC_ORDER.find((topic) => !completed.includes(topic)) ?? null)
    : null;
  useEffect(
    () => world.current?.highlightWorkshop(nextWorkshop),
    [world, nextWorkshop],
  );
  const guidance = readFountainGuidance({
    completedTopics: completed,
    rewardCount: rewards.count,
    acquiredRewardIds: rewards.rewardIds,
    approach: approach?.kind === "fountain" ? { kind: "fountain" } : null,
    viewerRole: session?.role ?? "solo",
  });
  return { rewards, guidance, nextWorkshop };
}
