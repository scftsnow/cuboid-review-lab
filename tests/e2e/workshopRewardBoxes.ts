import { expect, type Page } from "@playwright/test";
import type { TopicId } from "../../src/lesson/topics";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";

export async function expectWorkshopRewardBoxes(page: Page, topic: TopicId) {
  const ids = findRewardRuleByTopic(topic)?.parts.map(({ id }) => id);
  if (ids?.length !== 2) throw new Error("WORKSHOP_REWARD_TEST_RULE_MISSING");
  const display = page.getByRole("img", { name: "작업대에 빛나는 박스 2개" });
  const notice = page.getByTestId("workshop-reward-notice");
  await expect(display).toHaveAttribute("data-reward-ids", ids.join(" "));
  await expect(notice.getByRole("heading")).toHaveText("박스 2개 획득");
  expect(await notice.getAttribute("data-celebration")).toBeNull();
}
