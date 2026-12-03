import { expect, type Page } from "@playwright/test";
import { foldNetLayout } from "../../src/geometry/netFold";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import { buildNetMatchChallenges } from "../../src/lesson/workshopNetMatch";
import type { Topic } from "./netBrowserActions";
import { expectCenteredCorrect, workshopResult } from "./workshopResult";

export async function matchNetParts(page: Page, topic: Topic): Promise<void> {
  const panel = page.locator("aside.workbench-panel");
  const diagram = page.locator(".workshop-topic-visual .fold-view__diagram");
  const { correspond } = workshopNetCases(
    topic === "NET-C" ? "cube" : "cuboid",
  );
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: 827, height: 506 });
  expect(correspond.map(({ kind }) => kind)).toEqual([
    "edge",
    "edge",
    "vertex",
    "vertex",
  ]);
  for (const { layout, kind } of correspond) {
    const challenge = buildNetMatchChallenges(
      layout,
      foldNetLayout(layout),
    ).find((item) => item.kind === kind);
    if (!challenge) throw new Error("NET_MATCH_CHALLENGE_MISSING");
    await expect(panel.locator("[data-net-match-clue]")).toContainText(
      kind === "edge" ? "겹치는 선분 한 개" : "겹치는 점 두 개",
    );
    await expect(diagram).toBeInViewport({ ratio: 0.99 });
    await expect(diagram.locator("polygon")).toHaveCount(layout.faces.length);
    const part = (id: string) => diagram.locator(`[data-part-id="${id}"]`);
    await expect(part(challenge.clueId)).toHaveAttribute("data-marked", "");
    const originalDiagram = await diagram.elementHandle();
    await expect(panel.locator(".net-grid")).toHaveCount(0);
    await expect(panel.getByTestId("fold-slider")).toHaveCount(0);
    for (const [index, id] of challenge.answerIds.entries()) {
      await part(id)
        .locator(".fold-view__edge-hit, .fold-view__vertex-hit")
        .tap();
      if (index + 1 < challenge.answerIds.length) {
        await expect(part(id)).toHaveAttribute("data-marked", "");
        await expect(workshopResult(page)).toHaveCount(0);
      }
    }
    const result = await expectCenteredCorrect(page);
    await expect(result).toContainText("겹쳐요.");
    expect(await originalDiagram?.evaluate((node) => node.isConnected)).toBe(
      true,
    );
    await originalDiagram?.dispose();
    await result.getByRole("button", { name: "확인" }).tap();
  }
  if (originalViewport) await page.setViewportSize(originalViewport);
}
