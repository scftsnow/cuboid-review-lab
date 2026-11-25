import type { AvatarId } from "./avatarChoices";

export type ClassroomRole = "teacher" | "student";
export type ClassroomArea = "village" | "workshop";

export type Profile = { name: string; avatarId: AvatarId };

export type ClassroomSession = {
  id: string;
  token: string;
  className: string;
  spawnIndex: number;
  role: ClassroomRole;
  profile: Profile;
};

export type PlayerPose = {
  area: ClassroomArea;
  x: number;
  z: number;
  yaw: number;
};

export type ClassroomPeer = Profile & PlayerPose & { id: string };

export const CLASS_NAME_LIMIT = 36;
export const PLAYER_NAME_LIMIT = 16;
