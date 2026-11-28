import type { TopicId } from "../lesson/topics";
import { nearFountain, nearWorkshopDoor } from "./villageBuildings";
import { nearBench, nearRoomExit } from "./workshopRoom";

export type VillageApproach =
  | { kind: "door"; topicId: TopicId }
  | { kind: "bench" }
  | { kind: "fountain" }
  | { kind: "room-exit" }
  | null;

type ApproachInput = {
  phase: "walk" | "room";
  x: number;
  z: number;
};

type LegacyVillageApproach = Exclude<VillageApproach, { kind: "room-exit" }>;

// VillageScene의 WorkshopApproach 아직 room-exit를 선언하지 않아 공개 시그니처는 기존 타입에 맞춘다.
export function readVillageApproach(
  input: ApproachInput,
): LegacyVillageApproach;
export function readVillageApproach(input: ApproachInput): VillageApproach {
  const { phase, x, z } = input;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;

  switch (phase) {
    case "walk": {
      const door = nearWorkshopDoor(x, z);
      if (door) return { kind: "door", topicId: door.topicId };
      return nearFountain(x, z) ? { kind: "fountain" } : null;
    }
    case "room":
      if (nearRoomExit(x, z)) return { kind: "room-exit" };
      return nearBench(x, z) ? { kind: "bench" } : null;
    default:
      return null;
  }
}

export function villageApproachKey(approach: VillageApproach): string {
  if (approach?.kind === "door") return `door:${approach.topicId}`;
  return approach?.kind ?? "none";
}
