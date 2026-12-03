import {
  TOPICS,
  TOPIC_ORDER,
  requiredQuizIds,
  type TopicId,
} from "../lesson/topics";

export type WorkshopProgress = {
  topicId: TopicId;
  stepId: string | null;
  confirmedQuizIds: string[];
};

export type StudentProgressRow = {
  id: string;
  name: string;
  workshops: WorkshopProgress[];
};

export type ClassroomProgressResponse = {
  students: StudentProgressRow[];
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseConfirmedQuizIds(
  value: unknown,
  topicId: TopicId,
): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const canonicalIds = requiredQuizIds(topicId);
  const confirmedQuizIds: string[] = [];
  let previousIndex = -1;

  for (const quizId of value) {
    if (typeof quizId !== "string") {
      return null;
    }
    const index = canonicalIds.indexOf(quizId);
    if (index < 0 || index <= previousIndex) {
      return null;
    }
    previousIndex = index;
    confirmedQuizIds.push(quizId);
  }

  return confirmedQuizIds;
}

function parseWorkshopRow(
  value: unknown,
  expectedTopicId: TopicId,
): WorkshopProgress | null {
  if (!isRecord(value) || value.topicId !== expectedTopicId) {
    return null;
  }

  const stepId = value.stepId;
  if (
    stepId !== null &&
    (typeof stepId !== "string" ||
      !TOPICS[expectedTopicId].stepIds.includes(stepId))
  ) {
    return null;
  }

  if (!Object.prototype.hasOwnProperty.call(value, "confirmedQuizIds")) {
    return null;
  }
  const confirmedQuizIds = parseConfirmedQuizIds(
    value.confirmedQuizIds,
    expectedTopicId,
  );
  if (confirmedQuizIds === null) {
    return null;
  }

  return {
    topicId: expectedTopicId,
    stepId,
    confirmedQuizIds,
  };
}

export function parseWorkshopProgress(
  input: unknown,
): WorkshopProgress[] | null {
  const workshops =
    isRecord(input) && Object.prototype.hasOwnProperty.call(input, "workshops")
      ? input.workshops
      : input;

  if (workshops === null) {
    return null;
  }
  if (!Array.isArray(workshops)) {
    return null;
  }
  if (workshops.length === 0) {
    return [];
  }
  if (workshops.length !== TOPIC_ORDER.length) {
    return null;
  }

  const parsed: WorkshopProgress[] = [];
  for (let index = 0; index < TOPIC_ORDER.length; index += 1) {
    const row = parseWorkshopRow(workshops[index], TOPIC_ORDER[index]);
    if (row === null) {
      return null;
    }
    parsed.push(row);
  }
  return parsed;
}

export const WORKSHOPS_REQUIRED_FOR_WORK =
  "공방 5개를 모두 완료한 뒤 작품을 등록할 수 있어요.";

export function isWorkshopConfirmed({
  topicId,
  confirmedQuizIds,
}: WorkshopProgress): boolean {
  return confirmedQuizIds.length === requiredQuizIds(topicId).length;
}

export function hasConfirmedAllWorkshops(input: unknown): boolean {
  const workshops = parseWorkshopProgress(input);
  return (
    workshops !== null &&
    workshops.length === TOPIC_ORDER.length &&
    workshops.every(isWorkshopConfirmed)
  );
}
