import type { TopicId } from "../lesson/topics";
import type { WorkshopDoor } from "./villageBuildings";

export function createWorkshopVisit() {
  let activeDoor: WorkshopDoor | null = null;

  return {
    enter(door: WorkshopDoor): void {
      activeDoor = { ...door };
    },
    leave(): WorkshopDoor | null {
      const exitedDoor = activeDoor;
      activeDoor = null;
      return exitedDoor;
    },
    getTopic(): TopicId | null {
      return activeDoor?.topicId ?? null;
    },
  };
}
