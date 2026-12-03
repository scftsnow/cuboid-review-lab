import { getState } from "../progress/store";
import { completedWorkshopIds } from "../progress/workshopCompletion";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { projectWorkshopProgress } from "./classroomProgressProjection";

export function readStudentWorkshopProgress(memberId: string) {
  const state = getState();
  const rewards = readWorkshopRewardLedger(memberId).rewardIds;
  return projectWorkshopProgress(state, completedWorkshopIds(state, rewards));
}
