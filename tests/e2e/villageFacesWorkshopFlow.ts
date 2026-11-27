import { expect, type Page } from "@playwright/test";
import { expectCenteredCorrect } from "./workshopResult";

const faces = ["fBack", "fFront", "fBottom", "fTop", "fLeft", "fRight"];
const problems = [
  ["faces-find", "fTop", "fBottom", "opposite", "side"],
  ["faces-select", "fLeft", "fRight", "parallel", "perpendicular"],
] as const;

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
    await expect(activity.getByTestId("faces-submit")).toHaveCount(0);
    await activity.getByTestId("base-face-" + base).tap();
    const answer = (category: string, id: string) =>
      activity.getByTestId(category + "-face-option-" + id);
    await answer(first, index === 0 ? "fFront" : opposite).tap();
    for (const face of faces.filter((id) => id !== base && id !== opposite))
      await answer(second, face).tap();
    if (index === 0) {
      await expect(feedback).toContainText("다시 생각해 보세요");
      await expectUnawarded();
      await feedback.getByRole("button", { name: "다시 하기" }).tap();
      await expect(answer(second, "fFront")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await answer(first, opposite).tap();
    }
    await expect(feedback).toContainText("정답입니다");
    await expectCenteredCorrect(page);
    await feedback.getByRole("button", { name: "확인" }).tap();
  }
  await expect(
    page.getByRole("heading", { name: "받은 파츠 꾸미기" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "저장", exact: true }),
  ).toBeVisible();
}
