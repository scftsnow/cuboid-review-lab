import { expect, type Locator, type Page } from "@playwright/test";
import { Vector3 } from "three";
import type { FountainBox } from "../../src/village/fountainDraftStorage";
import { drag, project } from "./fountainBuilderTouch";

type Point = { x: number; y: number };

async function pinch(page: Page, anchor: Point, from: number, to: number) {
  const cdp = await page.context().newCDPSession(page);
  const first = { ...anchor, id: 0 };
  const second = (gap: number) => ({ x: anchor.x + gap, y: anchor.y, id: 1 });
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [first],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [first, second(from)],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [first, second(to)],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }
}

async function markerIsBlue(page: Page, canvas: Locator, point: Point) {
  const screenshot = (await canvas.screenshot()).toString("base64");
  const box = (await canvas.boundingBox())!;
  return page.evaluate(
    async ({ screenshot, point, box }) => {
      const source = new Image();
      source.src = "data:image/png;base64," + screenshot;
      await source.decode();
      const copy = document.createElement("canvas");
      copy.width = source.width;
      copy.height = source.height;
      const context = copy.getContext("2d")!;
      context.drawImage(source, 0, 0);
      const x = Math.round(((point.x - box.x) * source.width) / box.width);
      const y = Math.round(((point.y - box.y) * source.height) / box.height);
      const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
      return red < 65 && green > 55 && green < 150 && blue > 140;
    },
    { screenshot, point, box },
  );
}

export async function verifyFountainCornerControls(
  page: Page,
  canvas: Locator,
  first: FountainBox,
  readBox: () => Promise<FountainBox>,
) {
  const { origin, size } = first;
  const corner = new Vector3(
    origin.x + size.width - 0.5,
    origin.y + size.height - 0.5,
    origin.z + size.depth - 0.5,
  );
  const atDefault = await project(canvas, corner);
  await expect.poll(() => markerIsBlue(page, canvas, atDefault)).toBe(true);
  await pinch(page, atDefault, 80, 120);
  await expect(canvas).toHaveAttribute("data-assembly-zoom", "1.5");
  expect(await readBox()).toEqual(first);

  const atZoom = await project(canvas, corner, 1.5);
  await expect.poll(() => markerIsBlue(page, canvas, atZoom)).toBe(true);
  const up = await project(
    canvas,
    corner.clone().add(new Vector3(0, 1, 0)),
    1.5,
  );
  await drag(page, atZoom, up);
  await expect
    .poll(async () => (await readBox()).size)
    .toEqual({
      width: size.width + 1,
      height: size.height + 1,
      depth: size.depth + 1,
    });
  expect((await readBox()).origin).toEqual(origin);

  await pinch(page, atZoom, 120, 80);
  await expect(canvas).toHaveAttribute("data-assembly-zoom", "1");
}
