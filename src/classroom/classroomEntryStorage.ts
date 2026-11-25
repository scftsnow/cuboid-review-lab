import { getAvatar } from "./avatarChoices";
import type {
  ClassroomRole,
  ClassroomSession,
  Profile,
} from "./classroomContract";

type SavedClassroomEntry = Profile & { className: string; token: string };

function storageKey(role: ClassroomRole) {
  return `boxcraft.classroom.${role}.v1`;
}

export function loadClassroomEntry(
  role: ClassroomRole,
): SavedClassroomEntry | null {
  try {
    const raw = localStorage.getItem(storageKey(role));
    if (raw === null) return null;
    const entry: unknown = JSON.parse(raw);
    if (!entry || typeof entry !== "object") return null;
    if (
      !("className" in entry) ||
      typeof entry.className !== "string" ||
      !("name" in entry) ||
      typeof entry.name !== "string" ||
      !("avatarId" in entry) ||
      !("token" in entry) ||
      typeof entry.token !== "string"
    )
      return null;
    const avatar = getAvatar(entry.avatarId);
    return avatar
      ? {
          className: entry.className,
          name: entry.name,
          avatarId: avatar.id,
          token: entry.token,
        }
      : null;
  } catch {
    return null;
  }
}

export function saveClassroomEntry(session: ClassroomSession) {
  const { role, className, token, profile } = session;
  try {
    localStorage.setItem(
      storageKey(role),
      JSON.stringify({
        className,
        token,
        ...profile,
      } satisfies SavedClassroomEntry),
    );
    return true;
  } catch {
    return false;
  }
}
