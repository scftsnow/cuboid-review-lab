import { expect, type Page } from "@playwright/test";

export const workshopResult = (page: Page) =>
  page.getByRole("dialog", { name: "문제 결과", exact: true });

export async function expectCenteredCorrect(page: Page) {
  const dialog = workshopResult(page);
  const panel = dialog.locator(".feedback-panel--success");
  await expect(panel).toBeVisible();
  const actual = await dialog.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const panel = element.querySelector(".feedback-panel--success")!;
    return {
      dx: Math.abs(box.left + box.width / 2 - window.innerWidth / 2),
      dy: Math.abs(box.top + box.height / 2 - window.innerHeight / 2),
      reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      animation: getComputedStyle(panel).animationName,
      confetti: getComputedStyle(element, "::after").animationName,
      outline: getComputedStyle(panel).outlineStyle,
    };
  });
  expect(actual.dx).toBeLessThan(3);
  expect(actual.dy).toBeLessThan(3);
  expect(actual.outline).toBe("solid");
  expect(actual.confetti).toBe(
    actual.reduced ? "none" : "lesson-correct-confetti",
  );
  if (!actual.reduced)
    expect(actual.animation).toContain("village-correct-flash");
  return dialog;
}
