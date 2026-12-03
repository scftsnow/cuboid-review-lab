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

function boxCorner({ origin, size }: FountainBox, upper: boolean) {
  return new Vector3(
    origin.x + size.width - 0.5,
    origin.y + (upper ? size.height : 0) - 0.5,
    origin.z + size.depth - 0.5,
  );
}

async function stretchCorner(
  page: Page,
  canvas: Locator,
  corner: Vector3,
  direction: Vector3,
  zoom: number,
) {
  const original = await project(canvas, corner, zoom);
  const endpoint = await project(canvas, corner.clone().add(direction), zoom);
  const marker = nearestCorner(await visibleCorners(page, canvas), original);
  await drag(page, marker, {
    x: marker.x + endpoint.x - original.x,
    y: marker.y + endpoint.y - original.y,
  });
}

export async function verifyFountainCornerControls(
  page: Page,
  canvas: Locator,
  first: FountainBox,
  readBox: () => Promise<FountainBox>,
) {
  const { origin, size } = first;
  await expect
    .poll(async () => (await visibleCorners(page, canvas)).length)
    .toBe(8);
  const atDefault = nearestCorner(
    await visibleCorners(page, canvas),
    await project(canvas, boxCorner(first, true)),
  );
  await pinch(page, atDefault, 80, 120);
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-assembly-zoom")))
    .toBeCloseTo(1.5, 3);
  expect(await readBox()).toEqual(first);

  await expect
    .poll(async () => (await visibleCorners(page, canvas)).length)
    .toBe(8);
  await stretchCorner(
    page,
    canvas,
    boxCorner(first, true),
    new Vector3(0, 1, 0),
    1.5,
  );
  const taller = { ...size, height: size.height + 1 };
  await expect.poll(async () => (await readBox()).size).toEqual(taller);

  const undo = page.getByRole("button", { name: "실행 취소", exact: true });
  for (const [dimension, direction] of [
    ["width", new Vector3(1, 0, 0)],
    ["depth", new Vector3(0, 0, 1)],
  ] as const) {
    await stretchCorner(
      page,
      canvas,
      boxCorner(await readBox(), true),
      direction,
      1.5,
    );
    await expect
      .poll(async () => (await readBox()).size)
      .toEqual({ ...taller, [dimension]: size[dimension] + 1 });
    await undo.click();
    await expect.poll(async () => (await readBox()).size).toEqual(taller);
  }
  expect((await readBox()).origin).toEqual(origin);

  await pinch(
    page,
    await project(canvas, boxCorner(await readBox(), true), 1.5),
    120,
    80,
  );
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-assembly-zoom")))
    .toBeCloseTo(1, 3);

  await stretchCorner(
    page,
    canvas,
    boxCorner(await readBox(), false),
    new Vector3(0, -1, 0),
    1,
  );
  await expect
    .poll(async () => (await readBox()).size)
    .toEqual({ ...size, height: size.height + 2 });
  expect((await readBox()).origin).toEqual(origin);
  await undo.click();
  await expect.poll(async () => (await readBox()).size).toEqual(taller);
}

export async function verifyBoxDeletion(
  page: Page,
  readBoxes: () => Promise<readonly FountainBox[]>,
) {
  const previous = await readBoxes();
  await page.getByRole("button", { name: "박스 삭제", exact: true }).click();
  await expect.poll(readBoxes).toEqual(previous.slice(0, -1));
  await page.getByRole("button", { name: "실행 취소", exact: true }).click();
  await expect.poll(readBoxes).toEqual(previous);
}
