import { getAvatar } from "./avatarChoices";
import type {
  ClassroomRole,
  ClassroomSession,
  Profile,
} from "./classroomContract";
import { decodeBase64Url } from "./classroomInviteContract";
import { isValidProgressMemberId } from "../progress/progressStorageKey";

type ClassroomEntryScope = { installationId: string; classroomId: string };
type SavedClassroomEntry = Profile & {
  className: string;
  token: string;
  memberId?: string;
};

function storageKey(role: ClassroomRole, scope?: ClassroomEntryScope) {
  if (!scope) return `boxcraft.classroom.${role}.v1`;
  return `boxcraft.classroom.${role}.scope.v1.${scope.installationId}.${scope.classroomId}`;
}

function isScopedEntryId(value: string) {
  try {
    decodeBase64Url(value, 32, 32);
    return true;
  } catch {
    return false;
  }
}

function validScope(scope: ClassroomEntryScope) {
  return (
    isScopedEntryId(scope.installationId) && isScopedEntryId(scope.classroomId)
  );
}

export function loadClassroomEntry(
  role: ClassroomRole,
  scope?: ClassroomEntryScope,
): SavedClassroomEntry | null {
  if (scope && !validScope(scope)) return null;
  try {
    const raw = localStorage.getItem(storageKey(role, scope));
    if (raw === null) return null;
    const entry: unknown = JSON.parse(raw);
    if (!entry || typeof entry !== "object") return null;
    const saved = entry as Record<string, unknown>;
    if (
      typeof saved.className !== "string" ||
      typeof saved.name !== "string" ||
      !("avatarId" in saved) ||
      typeof saved.token !== "string"
    )
      return null;
    const memberId = saved.memberId;
    if (scope && !isValidProgressMemberId(memberId)) return null;
    const avatar = getAvatar(saved.avatarId);
    if (!avatar) return null;
    return {
      className: saved.className,
      name: saved.name,
      avatarId: avatar.id,
      token: saved.token,
      ...(scope && typeof memberId === "string" ? { memberId } : {}),
    };
  } catch {
    return null;
  }
}

export function saveClassroomEntry(
  session: ClassroomSession,
  scope?: ClassroomEntryScope,
) {
  if (scope && (!validScope(scope) || !isValidProgressMemberId(session.id)))
    return false;
  const { role, className, token, profile } = session;
  try {
    localStorage.setItem(
      storageKey(role, scope),
      JSON.stringify({
        className,
        token,
        ...profile,
        ...(scope ? { memberId: session.id } : {}),
      } satisfies SavedClassroomEntry),
    );
    return true;
  } catch {
    return false;
  }
}
