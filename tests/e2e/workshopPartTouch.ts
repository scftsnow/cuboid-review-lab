import { expect, type CDPSession, type Page } from "@playwright/test";
import { Group, Mesh, Raycaster, Vector2, Vector3, type Object3D } from "three";
import { benchSurface } from "../../src/village/workshopRoom";
import {
  buildWorkshopSolid,
  isWorkshopPart,
  workshopPartKinds,
  workshopPartLabels,
  workshopParts,
  type WorkshopPartKind,
} from "../../src/village/workshopSolids";
import { createVillageCamera } from "../../src/village/villageCamera";
type Point = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };
type Rotation = { x: number; y: number };
type Pixel = number[];
type Progress = ReturnType<Page["getByRole"]>;
type Counts = Record<WorkshopPartKind, number>;
type Touch = { page: Page; box: Box; rotation: Rotation; cdp: CDPSession };
const RADIANS_PER_PIXEL = 0.008;
const INITIAL_YAW = -0.54;
const PITCHES = [0, -0.84, 0.84, -1.44, 1.44];
const YAW_STEPS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7];
const MAX_DRAG_STEP = 88;
const FOUND_SUFFIX = "개를 모두 찾았어요!";
const COMPLETE_TEXT = "✓ 정답입니다! 구성 요소를 모두 찾았어요.";
const scene = buildWorkshopSolid("solid-cuboid");
const raycaster = new Raycaster();
const pointer = new Vector2();
const pageHeading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
export async function verifyWorkshopPartTouches(page: Page): Promise<void> {
  await expect(pageHeading(page, "구성 요소 알아보기")).toBeVisible();
  const canvas = page.locator("canvas").first();
  const box = (await canvas.boundingBox())!;
  const progress = page.getByRole("group", { name: "구성 요소 진행" });
  const status = page.getByRole("status");
  const armStatus = (text: string, exact: boolean) =>
    expect(status.getByText(text, { exact })).toBeVisible();
  await expect(progress).toBeVisible();
  await expect(progress.getByRole("button")).toHaveCount(0);
  const counts: Counts = { face: 0, edge: 0, vertex: 0 };
  const rotation: Rotation = { x: 0, y: INITIAL_YAW };
  const cdp = await page.context().newCDPSession(page);
  const touch: Touch = { page, box, rotation, cdp };
  await expectCounts(progress, counts);
  await expectActive(progress, "face", 0);
  await page.touchscreen.tap(box.x + 6, box.y + 6);
  await expectCounts(progress, counts);
  for (const [groupIndex, kind] of workshopPartKinds.entries()) {
    const ids = workshopParts[kind];
    const nextKind = workshopPartKinds[groupIndex + 1];
    let lastHighlight: { point: Point; color: Pixel } | undefined;
    for (const [index, id] of ids.entries()) {
      const last = index === ids.length - 1;
      await expectActive(progress, kind, index);
      const point = await findTouchPoint(touch, kind, id);
      const before = await screenshotPixel(page, box, point);
      counts[kind] = index + 1;
      const shown = expectCounts(progress, counts);
      const active = last ? undefined : expectActive(progress, kind, index + 1);
      const feedback = last
        ? armStatus(nextKind ? foundText(kind) : COMPLETE_TEXT, !nextKind)
        : undefined;
      const pixel = feedback?.then(() => screenshotPixel(page, box, point));
      await page.touchscreen.tap(point.x, point.y);
      await Promise.all([shown, last ? pixel : active]);
      if (feedback) {
        const after = (await pixel)!;
        expect(samePixel(before, after)).toBe(false);
        lastHighlight = { point, color: after };
      } else if (index === 0) {
        const after = await screenshotPixel(page, box, point);
        expect(samePixel(before, after)).toBe(false);
        await page.touchscreen.tap(point.x, point.y);
        await expectCounts(progress, counts);
      }
    }
    if (!nextKind) {
      await expect(pageHeading(page, "구성 요소 찾아 세기")).toBeVisible();
      await expect(progress).toHaveCount(0);
      return;
    }
    await expectActive(progress, nextKind, 0);
    if (!lastHighlight) throw new Error("WORKSHOP_PART_LAST_POINT_MISSING");
    const restored = await screenshotPixel(page, box, lastHighlight.point);
    expect(samePixel(lastHighlight.color, restored)).toBe(false);
  }
}
const countText = (kind: WorkshopPartKind, count: number) =>
  `${workshopPartLabels[kind]} ${count}/${workshopParts[kind].length}`;
const foundText = (kind: WorkshopPartKind) =>
  workshopPartLabels[kind] + " " + workshopParts[kind].length + FOUND_SUFFIX;
async function expectCounts(progress: Progress, counts: Counts) {
  for (const kind of workshopPartKinds) {
    await expect(
      progress.getByText(countText(kind, counts[kind]), { exact: true }),
    ).toBeVisible();
  }
}
async function expectActive(
  progress: Progress,
  kind: WorkshopPartKind,
  count: number,
) {
  const active = progress.locator('[aria-current="step"]');
  await expect(active).toHaveCount(1);
  await expect(active).toHaveText(new RegExp("^" + countText(kind, count)));
}
async function findTouchPoint(
  touch: Touch,
  kind: WorkshopPartKind,
  id: string,
): Promise<Point> {
  const current = projectPick(touch, kind, id);
  if (current) return current;
  const target = [touch.rotation.x, ...PITCHES]
    .flatMap((x) =>
      YAW_STEPS.map((turn) => ({ x, y: touch.rotation.y + turn * 0.44 })),
    )
    .find((candidate) =>
      projectPick({ ...touch, rotation: candidate }, kind, id),
    );
  if (!target)
    throw new Error("WORKSHOP_PART_NO_ORIENTATION:" + kind + ":" + id);
  let dx = Math.round((target.y - touch.rotation.y) / RADIANS_PER_PIXEL);
  let dy = Math.round((target.x - touch.rotation.x) / RADIANS_PER_PIXEL);
  while (dx !== 0 || dy !== 0) {
    const stepX = Math.max(-MAX_DRAG_STEP, Math.min(MAX_DRAG_STEP, dx));
    const stepY = Math.max(-MAX_DRAG_STEP, Math.min(MAX_DRAG_STEP, dy));
    await drag(touch, stepX, stepY);
    dx -= stepX;
    dy -= stepY;
  }
  const point = projectPick(touch, kind, id);
  if (!point)
    throw new Error("WORKSHOP_PART_AFTER_POSITION:" + kind + ":" + id);
  return point;
}
function projectPick(
  touch: Touch,
  kind: WorkshopPartKind,
  id: string,
): Point | undefined {
  const { box, rotation } = touch;
  const cameraModel = createVillageCamera();
  cameraModel.camera.aspect = box.width / box.height;
  cameraModel.camera.updateProjectionMatrix();
  cameraModel.update(new Vector3(), 0, "study", 1);
  cameraModel.camera.updateMatrixWorld(true);
  const display = new Group();
  display.position.copy(benchSurface);
  display.position.y += 0.91;
  display.rotation.set(rotation.x, rotation.y, 0);
  display.add(...scene.pickables);
  display.updateMatrixWorld(true);
  const part = scene.pickables.find((node) => node.userData.pickId === id);
  if (!(part instanceof Mesh)) return undefined;
  part.geometry.computeBoundingBox();
  const center = part.geometry.boundingBox!.getCenter(new Vector3());
  center.applyMatrix4(part.matrixWorld);
  const ndc = center.project(cameraModel.camera);
  if (Math.abs(ndc.x) > 0.94 || Math.abs(ndc.y) > 0.94) return undefined;
  const x = box.x + ((ndc.x + 1) / 2) * box.width;
  const y = box.y + ((1 - ndc.y) / 2) * box.height;
  pointer.set(
    ((x - box.x) / box.width) * 2 - 1,
    -((y - box.y) / box.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, cameraModel.camera);
  const candidates: Object3D[] = scene.pickables.filter(
    (node) =>
      typeof node.userData.pickId === "string" &&
      isWorkshopPart(kind, node.userData.pickId),
  );
  const nearest = raycaster.intersectObjects(candidates, false)[0];
  return nearest?.object.userData.pickId === id ? { x, y } : undefined;
}
async function drag(touch: Touch, dx: number, dy: number) {
  const { page, box, rotation, cdp } = touch;
  const start = (await page.evaluate(
    ({ box, dx, dy }) =>
      [0.38, 0.5, 0.62]
        .flatMap((fy) =>
          [0.3, 0.4, 0.5, 0.6].map((fx) => ({
            x: box.x + box.width * fx,
            y: box.y + box.height * fy,
          })),
        )
        .find(
          (point) =>
            document.elementFromPoint(point.x, point.y)?.tagName === "CANVAS" &&
            document.elementFromPoint(point.x + dx, point.y + dy)?.tagName ===
              "CANVAS",
        ),
    { box, dx, dy },
  ))!;
  const dispatch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    touchPoints: { x: number; y: number }[],
  ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await dispatch("touchStart", [start]);
  await dispatch("touchMove", [{ x: start.x + dx, y: start.y + dy }]);
  await dispatch("touchEnd", []);
  rotation.y += dx * RADIANS_PER_PIXEL;
  rotation.x += dy * RADIANS_PER_PIXEL;
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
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
