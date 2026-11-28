import { expect, type Page } from "@playwright/test";
import {
  buildWorkshopSolid,
  isWorkshopPart,
  workshopPartKinds,
  workshopPartLabels,
  workshopParts,
  type WorkshopPartKind,
} from "../../src/village/workshopSolids";
import { findTouchPoint, workshopCanvasTouch } from "./workshopCanvasTouch";
import { expectCenteredCorrect } from "./workshopResult";
type Point = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };
type Pixel = number[];
type Progress = ReturnType<Page["getByRole"]>;
const resultText: Record<WorkshopPartKind, string> = {
  face: "직육면체에는 면이 6개 있어요.",
  edge: "직육면체에는 모서리가 12개 있어요.",
  vertex: "직육면체에는 꼭짓점이 8개 있어요.",
};
const scene = buildWorkshopSolid("solid-cuboid");
const pageHeading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
export async function verifyWorkshopPartTouches(page: Page): Promise<void> {
  await expect(pageHeading(page, "구성 요소 찾아 세기")).toBeVisible();
  await expect(page.locator(".workbench-header")).toContainText("3/3");
  const touch = await workshopCanvasTouch(page, scene.pickables);
  const { box, cdp } = touch;
  const progress = page.getByRole("group", { name: "구성 요소 진행" });
  await expect(progress).toBeVisible();
  await expect(progress.getByRole("button")).toHaveCount(0);
  await expectActive(progress, "face", 0);
  await page.touchscreen.tap(box.x + 6, box.y + 6);
  await expectActive(progress, "face", 0);
  for (const kind of workshopPartKinds) {
    const ids = workshopParts[kind];
    for (const [index, id] of ids.entries()) {
      const last = index === ids.length - 1;
      await expectActive(progress, kind, index);
      const point = await findTouchPoint(
        touch,
        (part) => isWorkshopPart(kind, part),
        id,
      );
      const before =
        index === 0 ? await screenshotPixel(page, box, point) : null;
      await page.touchscreen.tap(point.x, point.y);
      if (last) {
        const popup = await expectCenteredCorrect(page);
        await expect(popup.locator(".feedback-explanation")).toHaveText(
          resultText[kind],
        );
        await expect(page.getByTestId("workshop-reward-notice")).toHaveCount(0);
        await popup.getByRole("button", { name: "확인" }).tap();
        continue;
      }
      await expectActive(progress, kind, index + 1);
      if (before) {
        const after = await screenshotPixel(page, box, point);
        expect(samePixel(before, after)).toBe(false);
        await page.touchscreen.tap(point.x, point.y);
        await expectActive(progress, kind, index + 1);
      }
    }
  }
  await cdp.detach();
  await expect(progress).toHaveCount(0);
  await expect(pageHeading(page, "박스 2개 획득")).toBeVisible();
}
async function expectActive(
  progress: Progress,
  kind: WorkshopPartKind,
  count: number,
) {
  const active = progress.locator('[aria-current="step"]');
  await expect(active).toHaveCount(1);
  await expect(progress).toHaveText(
    `찾은 ${workshopPartLabels[kind]} ${count}개`,
  );
}
async function screenshotPixel(
  page: Page,
  box: Box,
  point: Point,
): Promise<Pixel> {
  const size = 7;
  const x = Math.max(
    box.x,
    Math.min(Math.round(point.x) - 3, box.x + box.width - size),
  );
  const y = Math.max(
    box.y,
    Math.min(Math.round(point.y) - 3, box.y + box.height - size),
  );
  const png = await page.screenshot({
    clip: { x, y, width: size, height: size },
  });
  return page.evaluate<Pixel, { base64: string; x: number; y: number }>(
    async ({ base64, x: offsetX, y: offsetY }) => {
      const image = new Image();
      image.src = "data:image/png;base64," + base64;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("PIXEL_READBACK_UNAVAILABLE");
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(offsetX, offsetY, 1, 1).data);
    },
    {
      base64: png.toString("base64"),
      x: Math.round(point.x) - x,
      y: Math.round(point.y) - y,
    },
  );
}
const samePixel = (a: Pixel, b: Pixel) =>
  a.length === b.length && a.every((value, index) => value === b[index]);
