import { useEffect, type RefObject } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import { TOPIC_ORDER } from "../lesson/topics";
import { getState } from "../progress/store";
import { completedWorkshopIds } from "../progress/workshopCompletion";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { readFountainGuidance } from "./VillageFountainGuide";
import type { VillageWorld, WorkshopApproach } from "./villageScene";

export function useVillageGuide(
  world: RefObject<VillageWorld | null>,
  session: ClassroomSession | undefined,
  walking: boolean,
  approach: WorkshopApproach,
) {
  const student = session?.role === "student";
  const rewards = readWorkshopRewardLedger(student ? session.id : undefined);
  const completed = completedWorkshopIds(getState(), rewards.rewardIds);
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
