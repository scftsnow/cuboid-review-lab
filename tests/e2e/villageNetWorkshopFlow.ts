import { expect, type Page } from "@playwright/test";
import {
  isValidProgressMemberId,
  progressStorageKey,
} from "../../src/progress/progressStorageKey";
import {
  acknowledge,
  checkCorrespondence,
  gotoStep,
  moveFace,
  placeFace,
  retryFeedback,
  setFold,
  slideTo,
  type Placement,
  type Topic,
} from "./netBrowserActions";
import { expectCenteredCorrect } from "./workshopResult";

type Exhibits = Record<string, unknown>;
type ClassroomEntry = {
  className: string;
  token: string;
  name: string;
  avatarId: string;
};
type Flow = {
  layout: readonly Placement[];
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
const CUBOID_A: readonly Placement[] = [
  [4, 4, 0],
  [4, 7, 2],
  [6, 4, 4, 3],
  [0, 4, 5, 3],
  [4, 0, 3],
  [4, 11, 1],
];

const FLOWS: Record<Topic, Flow> = {
  "NET-C": {
    layout: CUBE_A,
    vertexMinimum: 3,
    move: [1, 3],
    placement: [1, 3, 1],
  },
  "NET-R": {
    layout: CUBOID_A,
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
  const feedback = page.getByRole("status", { name: "결과 확인" });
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
  await moveFace(page, "F6", ...flow.move, false);
  await expect(page.locator(".fold-view")).toHaveAttribute(
    "data-fold-state",
    "closed",
  );
  await (
    await expectCenteredCorrect(page)
  )
    .getByRole("button", { name: "확인" })
    .tap();

  await gotoStep(page, `${prefix}-complete`);
  await expect(page.getByTestId("net-submit")).toHaveCount(0);
  await placeFace(page, 0, [6, 7, 0]);
  await expect(feedback).toContainText("다시 생각해 보세요");
  await retryFeedback(page);
  await expect(page.locator("g.net-board")).toHaveCount(6);
  await moveFace(page, "F6", flow.placement[0], flow.placement[1]);
  await expect(feedback).toContainText("정답입니다");
  await expectCenteredCorrect(page);
  await acknowledge(page);
  expect(await readExhibits(page, accepted)).toEqual(exhibits);

  await gotoStep(page, `${prefix}-build`);
  for (const placement of flow.layout)
    await placeFace(page, placement[2], placement);
  await expect(feedback).toContainText("정답입니다");
  await expectCenteredCorrect(page);
  await acknowledge(page);
  await expect(
    page.getByRole("heading", { name: "받은 파츠 꾸미기" }),
  ).toBeVisible();
  const picker = page.getByRole("group", { name: "꾸밀 파츠 선택" });
  await expect(picker.getByRole("button", { name: "파츠 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const secondPart = picker.getByRole("button", { name: "파츠 2" });
  await secondPart.tap();
  await expect(secondPart).toHaveAttribute("aria-pressed", "true");
  const saved = await readExhibits(page, accepted);
  const other = topic === "NET-C" ? "NET-R" : "NET-C";
  expect(saved[topic]).toBeTruthy();
  expect(saved[other]).toEqual(exhibits[other]);
}
