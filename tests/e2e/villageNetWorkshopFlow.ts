import { expect, type Page } from "@playwright/test";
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
type Flow = {
  layouts: readonly (readonly Placement[])[];
  vertexMinimum: number;
  move: readonly [number, number];
  placement: Placement;
};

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

async function readExhibits(page: Page): Promise<Exhibits> {
  const raw = await page.evaluate(
    () => localStorage.getItem("cuboid-review-lab.progress.v1") ?? "",
  );
  if (!raw) return {};
  return (JSON.parse(raw) as { exhibits?: Exhibits }).exhibits ?? {};
}

export async function verifyNetWorkshopFlow(
  page: Page,
  topic: Topic,
): Promise<void> {
  const flow = FLOWS[topic];
  const prefix = topic.toLowerCase();
  const activity = page.locator(
    `section[aria-label="주제 학습"][data-topic="${topic}"]`,
  );
  const exhibits = await readExhibits(page);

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
  expect(await readExhibits(page)).toEqual(exhibits);

  await gotoStep(page, `${prefix}-build`);
  await buildAndSubmit(page, flow.layouts);
  await expect(activity.getByTestId("topic-complete")).toBeVisible();
  const saved = await readExhibits(page);
  const other = topic === "NET-C" ? "NET-R" : "NET-C";
  expect(saved[topic]).toBeTruthy();
  expect(saved[other]).toEqual(exhibits[other]);
}
