import type { TopicId } from "../lesson/topics";
import { nearFountain, nearWorkshopDoor } from "./villageBuildings";
import { nearBench } from "./workshopRoom";

export type VillageApproach =
  | { kind: "door"; topicId: TopicId }
  | { kind: "bench" }
  | { kind: "fountain" }
  | null;

export function readVillageApproach(input: {
  phase: "walk" | "room";
  x: number;
  z: number;
}): VillageApproach {
  const { phase, x, z } = input;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;

  switch (phase) {
    case "walk": {
      const door = nearWorkshopDoor(x, z);
      if (door) return { kind: "door", topicId: door.topicId };
      return nearFountain(x, z) ? { kind: "fountain" } : null;
    }
    case "room":
      return nearBench(x, z) ? { kind: "bench" } : null;
    default:
      return null;
  }
}

export function villageApproachKey(approach: VillageApproach): string {
  if (approach?.kind === "door") return `door:${approach.topicId}`;
  return approach?.kind ?? "none";
}
