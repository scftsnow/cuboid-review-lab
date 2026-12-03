import type { Locator, Page } from "@playwright/test";
import { PerspectiveCamera, Vector3 } from "three";

const SCALE = 0.3;
type Point = { x: number; y: number };

export async function project(
  canvas: Locator,
  position: Vector3,
  zoom = 1,
): Promise<Point> {
  const box = (await canvas.boundingBox())!;
  const aspect = box.width / box.height;
  const camera = new PerspectiveCamera(46, aspect, 0.01, 100);
  const azimuth = 0.68;
  const elevation = 0.68;
  const distance = 6.9 / (Math.min(aspect, 1) * zoom);
  const center = new Vector3(2.1, 0.45, 2.1);
  camera.position
    .copy(center)
    .add(
      new Vector3(
        distance * Math.sin(azimuth) * Math.cos(elevation),
        distance * Math.sin(elevation),
        distance * Math.cos(azimuth) * Math.cos(elevation),
      ),
    );
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const point = position.clone().multiplyScalar(SCALE).project(camera);
  return {
    x: box.x + (box.width * (point.x + 1)) / 2,
    y: box.y + (box.height * (1 - point.y)) / 2,
  };
}

export async function drag(page: Page, from: Point, to: Point) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [from],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [to],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }
}

export async function countModelPixels(page: Page, canvas: Locator) {
  const png = (await canvas.screenshot()).toString("base64");
  return page.evaluate(async (source) => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const copy = document.createElement("canvas");
    copy.width = image.width;
    copy.height = image.height;
    const context = copy.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, copy.width, copy.height);
    const topBackground = Math.floor(copy.height / 10);
    const sideBackground = Math.floor(copy.width / 10);
    const backgroundIndex = (topBackground * copy.width + sideBackground) * 4;
    const [r, g, b] = data.subarray(backgroundIndex, backgroundIndex + 3);
    let pixels = 0;
    for (let index = 0; index < data.length; index += 4) {
      const difference =
        Math.abs(data[index] - r) +
        Math.abs(data[index + 1] - g) +
        Math.abs(data[index + 2] - b);
      if (difference > 36) pixels += 1;
    }
    return pixels;
  }, png);
}
