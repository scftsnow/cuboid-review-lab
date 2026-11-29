import type { CDPSession, Page } from "@playwright/test";
import { Group, Mesh, Raycaster, Vector2, Vector3, type Object3D } from "three";
import { benchSurface } from "../../src/village/workshopRoom";
import {
  workshopModelHeight,
  WORKSHOP_DISPLAY_LIFT,
} from "../../src/village/workshopModel";
import { createVillageCamera } from "../../src/village/villageCamera";

type Point = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };
type Rotation = { x: number; y: number };
type Touch = {
  page: Page;
  box: Box;
  rotation: Rotation;
  cdp: CDPSession;
  pickables: readonly Object3D[];
  scale: number;
};

const RADIANS_PER_PIXEL = 0.008;
const INITIAL_YAW = -0.54;
const PITCHES = [0, -0.84, 0.84, -1.44, 1.44];
const YAW_STEPS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7];
const MAX_DRAG_STEP = 88;
const raycaster = new Raycaster();
const pointer = new Vector2();

export async function workshopCanvasTouch(
  page: Page,
  pickables: readonly Object3D[],
  scale = 1,
): Promise<Touch> {
  const box = await page.locator(".village-canvas").boundingBox();
  if (!box) throw new Error("Workshop canvas is missing");
  return {
    page,
    box,
    pickables,
    scale,
    rotation: { x: 0, y: INITIAL_YAW },
    cdp: await page.context().newCDPSession(page),
  };
}

export async function findTouchPoint(
  touch: Touch,
  eligible: (id: string) => boolean,
  id: string,
): Promise<Point> {
  const current = projectPick(touch, eligible, id);
  if (current) return current;
  const target = [touch.rotation.x, ...PITCHES]
    .flatMap((x) =>
      YAW_STEPS.map((turn) => ({ x, y: touch.rotation.y + turn * 0.44 })),
    )
    .find((candidate) =>
      projectPick({ ...touch, rotation: candidate }, eligible, id),
    );
  if (!target) throw new Error("WORKSHOP_PART_NO_ORIENTATION:" + id);
  let dx = Math.round((target.y - touch.rotation.y) / RADIANS_PER_PIXEL);
  let dy = Math.round((target.x - touch.rotation.x) / RADIANS_PER_PIXEL);
  while (dx !== 0 || dy !== 0) {
    const stepX = Math.max(-MAX_DRAG_STEP, Math.min(MAX_DRAG_STEP, dx));
    const stepY = Math.max(-MAX_DRAG_STEP, Math.min(MAX_DRAG_STEP, dy));
    await drag(touch, stepX, stepY);
    dx -= stepX;
    dy -= stepY;
  }
  const point = projectPick(touch, eligible, id);
  if (!point) throw new Error("WORKSHOP_PART_AFTER_POSITION:" + id);
  return point;
}
function projectPick(
  touch: Touch,
  eligible: (id: string) => boolean,
  id: string,
): Point | undefined {
  const { box, rotation, pickables, scale } = touch;
  const cameraModel = createVillageCamera();
  cameraModel.camera.aspect = box.width / box.height;
  cameraModel.camera.updateProjectionMatrix();
  cameraModel.update(new Vector3(), 0, "study", 1);
  cameraModel.camera.updateMatrixWorld(true);
  const display = new Group();
  display.position.copy(benchSurface);
  display.position.y += WORKSHOP_DISPLAY_LIFT;
  display.rotation.set(rotation.x, rotation.y, 0);
  display.scale.setScalar(scale);
  display.add(...pickables);
  display.position.y = workshopModelHeight(display, display.position.y);
  display.updateMatrixWorld(true);
  const part = pickables.find((node) => node.userData.pickId === id);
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
  const candidates: Object3D[] = pickables.filter(
    (node) =>
      typeof node.userData.pickId === "string" &&
      eligible(node.userData.pickId),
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
