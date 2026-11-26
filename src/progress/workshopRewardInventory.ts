import { findTopic, type TopicId } from "../lesson/topics";
import { isValidProgressMemberId } from "./progressStorageKey";
import {
  ALL_REWARD_IDS,
  findRewardPartSeed,
  findRewardRuleByQuizId,
  findRewardRuleByTopic,
} from "./workshopRewardRules";
import { getProgressMemberId, getState } from "./store";
import { isWorkshopPart, type WorkshopPart } from "./workshopParts";
const SOLO_REWARD_KEY = "boxcraft.workshop.rewards.v1";
type SuccessStatus = "granted" | "success-empty" | "already-granted";
type FailureStatus = "WORKSHOP_REWARDS_WRITE_FAILED" | "INVALID_QUIZ_ID";
export type WorkshopQuizRewardInput = {
  topicId: TopicId;
  quizId: string;
  correct: boolean;
};
export type WorkshopRewardResult =
  | {
      ok: true;
      status: SuccessStatus;
      grantedRewardIds: readonly string[];
      error: null;
    }
  | {
      ok: false;
      status: FailureStatus;
      grantedRewardIds: readonly string[];
      error: string;
    };
export type WorkshopRewardLedger = {
  memberId: string | null;
  rewardIds: readonly string[];
  parts: readonly WorkshopPart[];
  count: number;
};
type InternalLedger = { rewardIds: string[]; parts: WorkshopPart[] };
const confirmedQuizIds = new Set<string>();
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function activeMember(): string | null | false {
  const member = getProgressMemberId();
  if (member === null) return null;
  return isValidProgressMemberId(member) ? member : false;
}
function explicitMember(
  value: string | null | undefined,
): string | null | false {
  const member = value === undefined ? activeMember() : value;
  return member === null || isValidProgressMemberId(member) ? member : false;
}
function rewardKey(memberId: string | null): string {
  return memberId === null
    ? SOLO_REWARD_KEY
    : SOLO_REWARD_KEY + ".member." + memberId;
}
function emptyInternal(): InternalLedger {
  return { rewardIds: [], parts: [] };
}
function clonePart(part: WorkshopPart): WorkshopPart {
  return {
    id: part.id,
    dimensions: { ...part.dimensions },
    ...(part.faces === undefined ? {} : { faces: part.faces }),
  };
}
function partFromSeed(seed: {
  id: string;
  dimensions: WorkshopPart["dimensions"];
}): WorkshopPart {
  return { id: seed.id, dimensions: { ...seed.dimensions } };
}
function successResult(
  status: SuccessStatus,
  grantedRewardIds: readonly string[] = [],
): WorkshopRewardResult {
  return { ok: true, status, grantedRewardIds, error: null };
}
function failureResult(status: FailureStatus): WorkshopRewardResult {
  return { ok: false, status, grantedRewardIds: [], error: status };
}
function parseLedger(value: unknown): InternalLedger | null {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !Array.isArray(value.rewardIds) ||
    !Array.isArray(value.parts)
  )
    return null;
  const storedIds = value.rewardIds;
  const rewardIds = ALL_REWARD_IDS.filter((id) => storedIds.includes(id));
  const partsById = new Map<string, WorkshopPart>();
  for (const candidate of value.parts) {
    if (
      !isWorkshopPart(candidate) ||
      !rewardIds.includes(candidate.id) ||
      partsById.has(candidate.id)
    )
      continue;
    partsById.set(candidate.id, clonePart(candidate));
  }
  const parts = rewardIds.flatMap((id) => {
    const saved = partsById.get(id);
    if (saved !== undefined) return [saved];
    const seed = findRewardPartSeed(id);
    return seed === null ? [] : [partFromSeed(seed)];
  });
  return { rewardIds, parts };
}
function readInternal(memberId: string | null): InternalLedger {
  const storage = getStorage();
  if (storage === null) return emptyInternal();
  let raw: string | null = null;
  try {
    raw = storage.getItem(rewardKey(memberId));
  } catch {
    return emptyInternal();
  }
  if (raw === null) return emptyInternal();
  try {
    return parseLedger(JSON.parse(raw)) ?? emptyInternal();
  } catch {
    return emptyInternal();
  }
}
function writeInternal(
  memberId: string | null,
  ledger: InternalLedger,
): boolean {
  const storage = getStorage();
  if (storage === null) return false;
  try {
    storage.setItem(
      rewardKey(memberId),
      JSON.stringify({ version: 1, ...ledger }),
    );
  } catch {
    return false;
  }
  return true;
}
function toPublic(
  memberId: string | null,
  ledger: InternalLedger,
): WorkshopRewardLedger {
  return {
    memberId,
    rewardIds: [...ledger.rewardIds],
    parts: ledger.parts.map(clonePart),
    count: ledger.rewardIds.length,
  };
}
function acknowledgementKey(memberId: string | null, quizId: string): string {
  return (memberId === null ? "solo" : memberId) + ":" + quizId;
}
function storedAcknowledgement(quizId: string): boolean {
  const rule = findRewardRuleByQuizId(quizId);
  const record = rule && getState().topicStates[rule.topicId]?.results[quizId];
  return (
    record?.firstAcknowledged === true &&
    record.lastResult?.outcome === "correct"
  );
}
function designKey(part: WorkshopPart): string {
  const faces = part.faces as Record<string, unknown> | undefined;
  const keys = Object.keys(faces ?? {}).sort();
  const dimensions = part.dimensions;
  return JSON.stringify({
    dimensions: [dimensions.width, dimensions.height, dimensions.depth],
    faces: keys.map((key) => [key, faces?.[key]]),
  });
}
export function readWorkshopRewardLedger(
  memberId?: string,
): WorkshopRewardLedger {
  const selected = explicitMember(memberId);
  if (selected === false) return toPublic(null, emptyInternal());
  return toPublic(selected, readInternal(selected));
}
export function getWorkshopRewardCount(memberId?: string): number {
  return readWorkshopRewardLedger(memberId).count;
}
export function applyWorkshopQuizReward(
  input: WorkshopQuizRewardInput,
): WorkshopRewardResult {
  const topic = findTopic(input.topicId);
  const rule = findRewardRuleByTopic(input.topicId);
  if (
    topic === null ||
    rule === null ||
    !topic.quizzes.some((quiz) => quiz.id === input.quizId)
  )
    return failureResult("INVALID_QUIZ_ID");
  if (input.correct !== true) return successResult("success-empty");
  const memberId = activeMember();
  if (memberId === false) return successResult("success-empty");
  confirmedQuizIds.add(acknowledgementKey(memberId, input.quizId));
  const allAcknowledged = rule.requiredQuizIds.every(
    (quizId) =>
      confirmedQuizIds.has(acknowledgementKey(memberId, quizId)) ||
      storedAcknowledgement(quizId),
  );
  if (!allAcknowledged) return successResult("success-empty");
  const current = readInternal(memberId);
  const missing = rule.parts.filter(
    (part) => !current.rewardIds.includes(part.id),
  );
  if (missing.length === 0) return successResult("already-granted");
  const next: InternalLedger = {
    rewardIds: [...current.rewardIds, ...missing.map((part) => part.id)],
    parts: [...current.parts, ...missing.map(partFromSeed)],
  };
  if (!writeInternal(memberId, next))
    return failureResult("WORKSHOP_REWARDS_WRITE_FAILED");
  return successResult(
    "granted",
    missing.map((part) => part.id),
  );
}
export function updateWorkshopRewardPart(
  part: WorkshopPart,
): WorkshopRewardResult {
  if (!isWorkshopPart(part)) return successResult("success-empty");
  const memberId = activeMember();
  if (memberId === false) return successResult("success-empty");
  const current = readInternal(memberId);
  const index = current.parts.findIndex((saved) => saved.id === part.id);
  if (index < 0 || !current.rewardIds.includes(part.id))
    return successResult("success-empty");
  if (designKey(current.parts[index]) === designKey(part))
    return successResult("success-empty");
  const next: InternalLedger = {
    rewardIds: [...current.rewardIds],
    parts: current.parts.map((saved, position) =>
      position === index ? clonePart(part) : saved,
    ),
  };
  if (!writeInternal(memberId, next))
    return failureResult("WORKSHOP_REWARDS_WRITE_FAILED");
  return successResult("granted");
}
