import { expect, type Page } from "@playwright/test";

export async function verifyFountainToolRows(page: Page) {
  const canvas = page.locator('canvas[data-mode="assembly"]');
  const window = page.getByTestId("fountain-assembly");
  await expect(canvas).toBeVisible();
  const [assemblyBounds, canvasBounds] = await Promise.all([
    window.boundingBox(),
    canvas.boundingBox(),
  ]);
  expect(
    assemblyBounds!.y +
      assemblyBounds!.height -
      canvasBounds!.y -
      canvasBounds!.height,
  ).toBeLessThan(30);
  const boxTools = page.getByRole("group", { name: "박스 조작" });
  const modes = page.getByRole("group", { name: "작품 도구" });
  const history = page.getByRole("group", { name: "작업 기록" });
  await expect(boxTools.getByRole("button")).toHaveText([
    "박스 추가",
    "박스 삭제",
    "박스 복사",
  ]);
  await expect(modes.getByRole("button")).toHaveText([
    "위치/크기",
    "그리기",
    "색칠",
  ]);
  await expect(history.getByRole("button")).toHaveText([
    "실행 취소",
    "다시 실행",
  ]);
  for (const row of [boxTools, modes, history]) {
    const tops = await row
      .getByRole("button")
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      );
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  }
  const instruction = page.getByTestId("fountain-tool-instruction");
  await modes.getByRole("button", { name: "그리기", exact: true }).click();
  await expect(instruction).toContainText("선을 그리세요");
  await expect(boxTools.getByRole("button", { name: "박스 복사" })).toHaveCount(
    0,
  );
  await modes.getByRole("button", { name: "색칠", exact: true }).click();
  await expect(instruction).toContainText("면을 눌러 색을 칠하세요");
  await modes.getByRole("button", { name: "위치/크기", exact: true }).click();
  await expect(instruction).toContainText("놓을 위치로");
  await expect(
    boxTools.getByRole("button", { name: "박스 복사" }),
  ).toBeVisible();
}
