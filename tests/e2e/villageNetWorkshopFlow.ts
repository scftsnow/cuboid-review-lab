import { expect, type Page } from "@playwright/test";
import {
  isValidProgressMemberId,
  progressStorageKey,
} from "../../src/progress/progressStorageKey";
import {
  acknowledge,
  buildAndSubmit,
  checkCorrespondence,
  gotoStep,
  moveFace,
  placeFace,
  retryFeedback,
  setFold,
  slideTo,
  submit,
  type Placement,
  type Topic,
} from "./netBrowserActions";

type Exhibits = Record<string, unknown>;
type ClassroomEntry = {
  className: string;
  token: string;
  name: string;
  avatarId: string;
};
type Flow = {
  layouts: readonly (readonly Placement[])[];
  vertexMinimum: number;
  move: readonly [number, number];
  placement: Placement;
};

const CLASSROOM_STUDENT_ENTRY_KEY = "boxcraft.classroom.student.v1";
const NET_MEMBER_ID_INVALID = "NET_MEMBER_ID_INVALID";
const NET_MEMBER_SESSION_UNAVAILABLE = "NET_MEMBER_SESSION_UNAVAILABLE";

const CUBE_A: readonly Placement[] = [
  [1, 1, 1],
  [3, 1, 1],
  [0, 1, 1],
  [2, 1, 1],
  [1, 0, 1],
  [1, 2, 1],
];
const CUBE_B: readonly Placement[] = [
  [1, 0, 1],
  [1, 1, 1],
  [1, 2, 1],
  [1, 3, 1],
  [0, 1, 1],
  [2, 1, 1],
];
const CUBOID_A: readonly Placement[] = [
  [4, 4, 0],
  [4, 7, 2],
  [6, 4, 4, 3],
  [0, 4, 5, 3],
  [4, 0, 3],
  [4, 11, 1],
];
const CUBOID_B: readonly Placement[] = [
  [2, 2, 4],
  [0, 2, 2],
  [5, 2, 3],
  [7, 2, 5],
  [2, 0, 0, 3],
  [2, 6, 1, 3],
];

const FLOWS: Record<Topic, Flow> = {
  "NET-C": {
    layouts: [CUBE_A, CUBE_B],
    vertexMinimum: 3,
    move: [1, 3],
    placement: [1, 3, 1],
  },
  "NET-R": {
    layouts: [CUBOID_A, CUBOID_B],
    vertexMinimum: 2,
    move: [0, 7],
    placement: [0, 7, 0],
  },
};

function requireMemberId(value: unknown): string {
  if (!isValidProgressMemberId(value)) throw new Error(NET_MEMBER_ID_INVALID);
  return value;
}

async function readClassroomEntry(page: Page): Promise<ClassroomEntry | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    try {
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== "object") return null;
      const entry = value as Partial<ClassroomEntry>;
      if (
        typeof entry.className !== "string" ||
        typeof entry.token !== "string" ||
        typeof entry.name !== "string" ||
        typeof entry.avatarId !== "string"
      )
        return null;
      return {
        className: entry.className,
        token: entry.token,
        name: entry.name,
        avatarId: entry.avatarId,
      };
    } catch {
      return null;
    }
  }, CLASSROOM_STUDENT_ENTRY_KEY);
}

export async function activeMemberId(page: Page): Promise<string> {
  const entry = await readClassroomEntry(page);
  if (!entry) throw new Error(NET_MEMBER_SESSION_UNAVAILABLE);
  const response = await page.request.post("/api/classroom/join", {
    data: entry,
  });
  if (!response.ok()) throw new Error(NET_MEMBER_SESSION_UNAVAILABLE);
  const session = (await response.json()) as { id?: unknown; token?: unknown };
  const id = session.id;
  if (session.token !== entry.token || !isValidProgressMemberId(id))
    throw new Error(NET_MEMBER_SESSION_UNAVAILABLE);
  return id;
}

export async function readExhibits(
  page: Page,
  memberId?: string,
): Promise<Exhibits> {
  const member = requireMemberId(memberId ?? (await activeMemberId(page)));
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key) ?? "",
    progressStorageKey(member),
  );
  if (!raw) return {};
  return (JSON.parse(raw) as { exhibits?: Exhibits }).exhibits ?? {};
}

export async function verifyNetWorkshopFlow(
  page: Page,
  topic: Topic,
  memberId?: string,
): Promise<void> {
  const flow = FLOWS[topic];
  const prefix = topic.toLowerCase();
  const activity = page.locator(
    `section[aria-label="주제 학습"][data-topic="${topic}"]`,
  );
  const accepted = await activeMemberId(page);
  if (memberId !== undefined && memberId !== accepted)
    throw new Error(NET_MEMBER_ID_INVALID);
  const exhibits = await readExhibits(page, accepted);

  if (topic === "NET-C") {
    await setFold(page, false);
    await setFold(page, true);
  }
  await gotoStep(page, `${prefix}-correspond`);
  await checkCorrespondence(page, flow.vertexMinimum);
  await gotoStep(page, `${prefix}-fix`);
  await slideTo(page, true);
  await expect(page.locator(".fold-view")).toHaveAttribute(
    "data-fold-state",
    "unclosed",
  );
  await moveFace(page, "F6", ...flow.move);
  await expect(page.locator(".fold-view")).toHaveAttribute(
    "data-fold-state",
    "closed",
  );

  await gotoStep(page, `${prefix}-complete`);
  await submit(page, false, /INCOMPLETE_FACE_SET/);
  await retryFeedback(page);
  await placeFace(page, 0, flow.placement);
  await setFold(page, true);
  await submit(page, true);
  await acknowledge(page);
  expect(await readExhibits(page, accepted)).toEqual(exhibits);

  await gotoStep(page, `${prefix}-build`);
  await buildAndSubmit(page, flow.layouts);
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  const saved = await readExhibits(page, accepted);
  const other = topic === "NET-C" ? "NET-R" : "NET-C";
  expect(saved[topic]).toBeTruthy();
  expect(saved[other]).toEqual(exhibits[other]);
}
