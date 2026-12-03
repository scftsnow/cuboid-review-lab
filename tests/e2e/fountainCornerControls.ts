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

async function visibleCorners(page: Page, canvas: Locator): Promise<Point[]> {
  const screenshot = (await canvas.screenshot()).toString("base64");
  const box = (await canvas.boundingBox())!;
  return page.evaluate(
    async ({ screenshot, box }) => {
      const source = new Image();
      source.src = "data:image/png;base64," + screenshot;
      await source.decode();
      const copy = document.createElement("canvas");
      copy.width = source.width;
      copy.height = source.height;
      const context = copy.getContext("2d")!;
      context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      const blue = new Set<number>();
      for (let i = 0; i < data.length; i += 4) {
        if (
          data[i] < 65 &&
          data[i + 1] > 55 &&
          data[i + 1] < 150 &&
          data[i + 2] > 140
        )
          blue.add(i / 4);
      }
      const markers: Point[] = [];
      for (const start of blue) {
        blue.delete(start);
        const pending = [start];
        let sumX = 0;
        let sumY = 0;
        for (const pixel of pending) {
          sumX += pixel % copy.width;
          sumY += Math.floor(pixel / copy.width);
          for (const next of [
            pixel - 1,
            pixel + 1,
            pixel - copy.width,
            pixel + copy.width,
          ]) {
            if (blue.delete(next)) pending.push(next);
          }
        }
        if (pending.length >= 30)
          markers.push({
            x: box.x + (sumX * box.width) / (copy.width * pending.length),
            y: box.y + (sumY * box.height) / (copy.height * pending.length),
          });
      }
      return markers;
    },
    { screenshot, box },
  );
}

function nearestCorner(markers: Point[], point: Point) {
  return markers.reduce((nearest, current) =>
    Math.hypot(current.x - point.x, current.y - point.y) <
    Math.hypot(nearest.x - point.x, nearest.y - point.y)
      ? current
      : nearest,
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
  await expect
    .poll(async () => (await visibleCorners(page, canvas)).length)
    .toBe(8);
  const atDefault = nearestCorner(
    await visibleCorners(page, canvas),
    await project(canvas, corner),
  );
  await pinch(page, atDefault, 80, 120);
  await expect(canvas).toHaveAttribute("data-assembly-zoom", "1.5");
  expect(await readBox()).toEqual(first);

  await expect
    .poll(async () => (await visibleCorners(page, canvas)).length)
    .toBe(8);
  const originalTop = await project(canvas, corner, 1.5);
  const atZoom = nearestCorner(await visibleCorners(page, canvas), originalTop);
  const up = await project(
    canvas,
    corner.clone().add(new Vector3(0, 1, 0)),
    1.5,
  );
  await drag(page, atZoom, {
    x: atZoom.x + up.x - originalTop.x,
    y: atZoom.y + up.y - originalTop.y,
  });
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

  const bottom = new Vector3(corner.x + 1, origin.y - 0.5, corner.z + 1);
  const originalBottom = await project(canvas, bottom);
  const below = await project(
    canvas,
    bottom.clone().add(new Vector3(1, -1, 1)),
  );
  const bottomMarker = nearestCorner(
    await visibleCorners(page, canvas),
    originalBottom,
  );
  await drag(page, bottomMarker, {
    x: bottomMarker.x + below.x - originalBottom.x,
    y: bottomMarker.y + below.y - originalBottom.y,
  });
  await expect
    .poll(async () => (await readBox()).size)
    .toEqual({
      width: size.width + 2,
      height: size.height + 2,
      depth: size.depth + 2,
    });
  expect((await readBox()).origin).toEqual(origin);
  await page.getByRole("button", { name: "실행 취소", exact: true }).click();
  await expect
    .poll(async () => (await readBox()).size.height)
    .toBe(size.height + 1);
}

export async function verifyBoxDeletion(
  page: Page,
  readBoxes: () => Promise<readonly FountainBox[]>,
) {
  const previous = await readBoxes();
  await page.getByRole("button", { name: "박스 지우기", exact: true }).click();
  await expect.poll(readBoxes).toEqual(previous.slice(0, -1));
  await page.getByRole("button", { name: "실행 취소", exact: true }).click();
  await expect.poll(readBoxes).toEqual(previous);
}
