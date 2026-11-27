import { expect, type Page } from "@playwright/test";
import { getSolidTopology } from "../../src/geometry/solid";
import { buildSolidScene } from "../../src/scene/solidScene";
import { findTouchPoint, workshopCanvasTouch } from "./workshopCanvasTouch";
import { expectCenteredCorrect } from "./workshopResult";

const faces = ["fBack", "fFront", "fBottom", "fTop", "fLeft", "fRight"];
const problems = [
  ["faces-find", "fTop", "fBottom", "opposite", "side"],
  ["faces-select", "fLeft", "fRight", "parallel", "perpendicular"],
] as const;

async function touchFaces(page: Page) {
  const topology = getSolidTopology("solid-cuboid");
  if (!topology.ok) throw new Error("Missing cuboid topology");
  const { pickables } = buildSolidScene(topology.value, {
    visibleParts: ["face"],
    opaqueFaces: false,
  });
  const touch = await workshopCanvasTouch(page, pickables, 1.05);
  return {
    async pick(id: string) {
      const point = await findTouchPoint(
        touch,
        (candidate) => faces.includes(candidate),
        id,
      );
      await page.touchscreen.tap(point.x, point.y);
    },
    dispose: () => touch.cdp.detach(),
  };
}

const mode = (page: Page, key: string) =>
  page.locator('.workbench-tools [data-face-pick-mode="' + key + '"]');

export async function answerFaceRelation(page: Page) {
  const [, base, opposite, first, second] = problems[1];
  const target = await touchFaces(page);
  try {
    await target.pick(base);
    await expect(mode(page, first)).toHaveAttribute("aria-pressed", "true");
    await target.pick(opposite);
    await expect(mode(page, second)).toHaveAttribute("aria-pressed", "true");
    for (const id of faces.filter((id) => id !== base && id !== opposite))
      await target.pick(id);
  } finally {
    await target.dispose();
  }
}

export async function verifyFacesWorkshopFlow(
  page: Page,
  expectUnawarded: () => Promise<unknown>,
) {
  const activity = page.locator('section[data-topic="FACES"]');
  const feedback = activity.getByRole("status", { name: "결과 확인" });
  const next = page.getByRole("button", { name: "다음 활동", exact: true });
  for (const [
    index,
    [step, base, opposite, first, second],
  ] of problems.entries()) {
    for (
      let i = 0;
      i < 4 && (await activity.getAttribute("data-step")) !== step;
      i++
    )
      await next.tap();
    await expect(activity).toHaveAttribute("data-step", step);
    await expect(activity.locator("aside [data-face-pick-mode]")).toHaveCount(
      0,
    );
    if (index === 0) {
      const target = await touchFaces(page);
      try {
        await target.pick(base);
        await expect(mode(page, first)).toHaveAttribute("aria-pressed", "true");
        await target.pick("fFront");
        await expect(mode(page, second)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        for (const id of faces.filter((id) => id !== base && id !== opposite))
          await target.pick(id);
        await expect(feedback).toContainText("다시 생각해 보세요");
        await expectUnawarded();
        await feedback.getByRole("button", { name: "다시 하기" }).tap();
        await expect(mode(page, second)).toContainText("4/4");
        await mode(page, first).tap();
        await target.pick(opposite);
      } finally {
        await target.dispose();
      }
    } else await answerFaceRelation(page);
    await expect(feedback).toContainText("정답입니다");
    await expectCenteredCorrect(page);
    await feedback.getByRole("button", { name: "확인" }).tap();
  }
  await expect(
    page.getByRole("heading", { name: "박스 2개 획득" }),
  ).toBeVisible();
}
