import { expect, test, type CDPSession, type Page } from "@playwright/test";
import {
  TOPICS as fixtureTopics,
  TOPIC_ORDER as fixtureOrder,
  requiredQuizIds as fixtureQuizzes,
} from "../../src/lesson/topics";
import { progressStorageKey as fixtureProgressKey } from "../../src/progress/progressStorageKey";
import { WORKSHOP_REWARD_RULES as fixtureRewards } from "../../src/progress/workshopRewardRules";
import * as touchStudent from "./villageTouchStudent";
import { observeVillagePose, walkFountain } from "./villageFountainWalk";

test.use({
  reducedMotion: "reduce",
  deviceScaleFactor: 1,
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Uses Chromium CDP to drive the village touch joystick.",
);

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function seedEligibleStudent(page: Page): Promise<void> {
  const parts = fixtureRewards.flatMap((rule) => rule.parts);
  const payload = {
    version: 1,
    exhibits: { "NET-C": null, "NET-R": null },
    topicStates: Object.fromEntries(
      fixtureOrder.map((topicId) => [
        topicId,
        {
          stepId: fixtureTopics[topicId].stepIds[0],
          quizzes: Object.fromEntries(
            fixtureQuizzes(topicId).map((quizId) => [
              quizId,
              {
                lastResult: {
                  quizId,
                  correct: true,
                  reasonCodes: [],
                  payload: { outcome: "correct" },
                },
                awaitingAck: false,
                everAcknowledged: true,
              },
            ]),
          ),
        },
      ]),
    ),
  };

  await page.addInitScript(
    ({ progressKeyPrefix, payload, parts }) => {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        const stored = get.call(this, key);
        if (stored !== null || this !== window.localStorage) return stored;
        const snapshot = key.startsWith(progressKeyPrefix)
          ? payload
          : key.startsWith("boxcraft.workshop.rewards.v1.member.")
            ? { version: 1, parts, rewardIds: parts.map(({ id }) => id) }
            : null;
        if (snapshot === null) return null;
        const value = JSON.stringify(snapshot);
        this.setItem(key, value);
        return value;
      };
    },
    {
      progressKeyPrefix: fixtureProgressKey("verify_user").replace(
        /verify_user$/,
        "",
      ),
      payload,
      parts,
    },
  );
}

async function openExhibition(
  page: Page,
  cdp: CDPSession,
  pose: ReturnType<typeof observeVillagePose>,
): Promise<void> {
  await walkFountain(page, cdp, pose, "작품 전시장 열기");
  await button(page, "작품 전시장 열기").tap();
}

async function expectTopActions(page: Page) {
  const create = button(page, "새 작품 만들기");
  const close = button(page, "닫기");
  await expect(create).toBeVisible();
  await expect(close).toBeVisible();

  const [createBox, closeBox] = await Promise.all([
    create.boundingBox(),
    close.boundingBox(),
  ]);
  expect(createBox).not.toBeNull();
  expect(closeBox).not.toBeNull();
  expect(Math.abs(createBox!.y - closeBox!.y)).toBeLessThan(2);

  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  for (const box of [createBox!, closeBox!]) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport!.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport!.height);
  }
  return { create, close };
}

test("학생 전시장 상단에서 새 작품과 닫기를 사용한다", async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 412, height: 820 });
  await seedEligibleStudent(page);
  const pose = observeVillagePose(page);
  await touchStudent.createVillageTouchStudent(page);
  const cdp = await page.context().newCDPSession(page);
  try {
    await openExhibition(page, cdp, pose);
    await expect(
      page.getByRole("heading", { name: "작품 전시장" }),
    ).toBeVisible();
    await expect(button(page, "내 박스 꾸미기")).toHaveCount(0);
    await expect(
      page.locator('aside.workbench-panel[aria-label="내 박스 꾸미기"]'),
    ).toHaveCount(0);

    const first = await expectTopActions(page);
    await first.close.tap();
    await expect(page.locator("main.village")).toHaveAttribute(
      "data-stage",
      "walk",
    );

    await openExhibition(page, cdp, pose);
    const reopened = await expectTopActions(page);
    await reopened.create.tap();
    await expect(page.locator("section.fountain-assembly")).toBeVisible();
    await expect(button(page, "위치/크기")).toBeVisible();
  } finally {
    await cdp.detach();
  }
});
