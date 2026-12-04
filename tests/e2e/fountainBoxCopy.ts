import { expect, type Locator, type Page } from "@playwright/test";
import { Vector3 } from "three";
import type { FountainBox } from "../../src/village/fountainDraftStorage";
import { drag, project } from "./fountainBuilderTouch";

export async function verifyFountainBoxCopy(
  page: Page,
  canvas: Locator,
  readBoxes: () => Promise<readonly FountainBox[]>,
) {
  const before = await readBoxes();
  const original = before[0];
  await page.getByRole("button", { name: "위치/크기", exact: true }).click();
  const location = new Vector3(
    original.origin.x + (original.size.width - 1) / 2,
    original.origin.y + original.size.height - 0.5,
    original.origin.z + (original.size.depth - 1) / 2,
  );
  const point = await project(canvas, location);
  await page.touchscreen.tap(point.x, point.y);
  const copy = page.getByRole("button", { name: "박스 복사", exact: true });
  await expect(copy).toBeEnabled();
  await copy.click();
  await expect(page.getByTestId("fountain-tool-instruction")).toContainText(
    "놓을 위치로",
  );
  expect(await readBoxes()).toEqual(before);

  const target = await project(canvas, new Vector3(9, -0.5, 4));
  await drag(page, point, target);
  await expect
    .poll(async () => (await readBoxes()).length)
    .toBe(before.length + 1);
  const duplicate = (await readBoxes()).at(-1)!;
  expect(duplicate.placementId).not.toBe(original.placementId);
  expect(duplicate).toMatchObject({
    partId: original.partId,
    size: original.size,
    rotation: original.rotation,
  });
  expect(duplicate.faces).toEqual(original.faces);
  await page.getByRole("button", { name: "실행 취소", exact: true }).click();
  await expect.poll(readBoxes).toEqual(before);
}
