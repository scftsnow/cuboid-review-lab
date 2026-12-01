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

export const CLASSROOM_NAME_LIMIT = 8;

const segments = new Intl.Segmenter("ko");

export function classroomNameLength(name: string) {
  return [...segments.segment(name.trim())].length;
}
