import type { CDPSession, Locator, Page, Request } from "@playwright/test";
// @ts-expect-error - Node ESM loads this helper directly.
import { VILLAGE_WALK_SPEED } from "../../src/village/villageMotion.ts";
// @ts-expect-error - Node ESM loads this helper directly.
import * as map from "../../src/village/villageBuildings.ts";
const villagePresence = (request: Request) =>
  request.method() === "POST" &&
  request.url().endsWith("/api/classroom/presence") &&
  request.postDataJSON()?.area === "village";
export type WorkshopTopic = "SOLID" | "SKETCH" | "FACES" | "NET-C" | "NET-R";
export type VillageTouchStudent = {
  openWorkshop(topic: WorkshopTopic): Promise<void>;
  returnToDoor(topic: WorkshopTopic): Promise<void>;
  reopenWorkshop(topic: WorkshopTopic): Promise<void>;
};
type Pose = { x: number; z: number; yaw: number };
type Door = { title: string; x: number; z: number };
type Topic = WorkshopTopic | undefined;
const SAMPLE_MS = 260;
const ROUTE_ERROR = "VILLAGE_TOUCH_ROUTE_FAILED";
const DOORS: Record<WorkshopTopic, Door> = {
  SOLID: { title: "1번 · 직육면체와 정육면체", x: 0, z: -11.85 },
  SKETCH: { title: "2번 · 겨냥도", x: -13, z: -5.85 },
  FACES: { title: "3번 · 면의 성질", x: -13, z: 11.1 },
  "NET-C": { title: "4번 · 정육면체 전개도", x: 13, z: 11.25 },
  "NET-R": { title: "5번 · 직육면체 전개도", x: 13, z: -5.65 },
};
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const actionLabel = (page: Page) => page.locator(".village-action span");
const region = (page: Page, topic: WorkshopTopic) =>
  topic === "SOLID"
    ? page.locator("aside.workbench-panel")
    : page.locator(`section[aria-label="주제 학습"][data-topic="${topic}"]`);
function fail(stage: string, topic: Topic, reason: string): never {
  const suffix = `${topic ? ` topic=${topic}` : ""}${reason ? `: ${reason}` : ""}`;
  throw Object.assign(new Error(`${ROUTE_ERROR} at ${stage}${suffix}`), {
    code: ROUTE_ERROR,
  });
}
function wrap(step: string, topic: Topic, error: unknown) {
  if (String(error).includes(ROUTE_ERROR)) throw error;
  fail(step, topic, error instanceof Error ? error.message : String(error));
}
function doorInfo(topic: WorkshopTopic): Door {
  const info = DOORS[topic];
  if (!info) fail("topic", topic, "unknown workshop topic");
  return info;
}
async function readDoor(page: Page): Promise<string | null> {
  return await actionLabel(page).evaluateAll(
    (nodes) =>
      nodes.map((node) => node.textContent?.trim()).find(Boolean) ?? null,
  );
}
export async function finishStudentWelcome(page: Page): Promise<void> {
  const welcome = page.locator(".village-welcome");
  const next = welcome.getByRole("button", { name: "다음", exact: true });
  const finish = welcome.getByRole("button", { name: "마을 둘러보기" });
  const joystick = page.getByRole("group", { name: "이동 조이스틱" });
  for (let i = 0; i < 175; i += 1) {
    if (await finish.isVisible()) {
      await finish.tap();
      return;
    }
    if (await next.isVisible()) {
      await next.tap();
      continue;
    }
    if (await joystick.isVisible()) return;
    await page.waitForTimeout(SAMPLE_MS);
  }
  throw new Error("Welcome notices or joystick did not appear");
}
export async function createVillageTouchStudent(
  page: Page,
): Promise<VillageTouchStudent> {
  page.setDefaultTimeout(45_000);
  let pose: Pose | null = null;
  const className = `검${Date.now().toString(36).slice(-7)}`;
  page.on("request", (request) => {
    if (!villagePresence(request)) return;
    try {
      const body = request.postDataJSON() as Pose & { area?: string };
      if ([body.x, body.z, body.yaw].every(Number.isFinite))
        pose = { x: body.x, z: body.z, yaw: body.yaw };
    } catch {
      return;
    }
  });
  let joystick: Locator;
  try {
    const fixture = await page.request.post("/api/classroom/create", {
      data: { className, name: "모래", avatarId: "robot" },
    });
    if (!fixture.ok()) throw new Error(`classroom HTTP ${fixture.status()}`);
    await page.goto("/student/");
    await button(page, "시작하기").tap({ timeout: 35_000 });
    await page.getByLabel("학급 이름", { exact: true }).fill(className);
    await button(page, "다음").tap();
    await page.getByLabel("이름", { exact: true }).fill("나래");
    await button(page, "선택").tap();
    await finishStudentWelcome(page);
    joystick = page.getByRole("group", { name: "이동 조이스틱" });
    await joystick.waitFor({ timeout: 35_000 });
    for (let i = 0; i < 28 && !pose; i += 1)
      await page.waitForTimeout(SAMPLE_MS);
    if (!pose) throw new Error("No live village pose observed");
  } catch (error) {
    wrap("fixture-entry", undefined, error);
  }
  let cdp: CDPSession;
  try {
    cdp = await page.context().newCDPSession(page);
  } catch (error) {
    wrap("fixture-entry", undefined, error);
  }
  function requirePose(stage: string, topic?: WorkshopTopic): Pose {
    if (!pose) fail(stage, topic, "no live village presence");
    return pose;
  }
  async function touch(
    dx: number,
    dy: number,
    wait: number,
    stage: string,
  ): Promise<void> {
    const box = await joystick.boundingBox();
    if (!box) fail(stage, undefined, "joystick unavailable");
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    try {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [center],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: center.x + dx, y: center.y + dy }],
      });
      await page.waitForTimeout(wait);
    } finally {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }
    if (stage === "walk")
      await page.waitForRequest(villagePresence, { timeout: 4_000 });
    else await page.waitForTimeout(SAMPLE_MS);
  }
  async function go(x: number, z: number, topic: WorkshopTopic) {
    for (let i = 0; i < 60; i += 1) {
      if ((await readDoor(page)) === doorInfo(topic).title) return;
      const here = requirePose("walk", topic);
      const [dx, dz] = [x - here.x, z - here.z];
      const distance = Math.hypot(dx, dz);
      if (distance < 1.35) return;
      const heading = Math.atan2(dx, dz);
      const error = Math.atan2(
        Math.sin(heading - here.yaw),
        Math.cos(heading - here.yaw),
      );
      const size = Math.abs(error);
      if (size > 0.6) {
        const strength = Math.min(37, Math.max(12, Math.round(size * 44)));
        const wait = Math.min(260, Math.max(60, size * 180));
        await touch(error > 0 ? -strength : strength, 0, wait, "walk");
      } else {
        const steer = -Math.max(-18, Math.min(18, error * 30));
        const wait = Math.min(
          1050,
          Math.max(125, ((distance - 0.18) / VILLAGE_WALK_SPEED) * 1000 + 45),
        );
        await touch(steer, -42, wait, "walk");
      }
    }
    const at = JSON.stringify(pose);
    fail("walk", topic, `could not reach ${x}, ${z} from ${at}`);
  }
  async function waitForDoor(step: string, topic: WorkshopTopic) {
    const expected = doorInfo(topic).title;
    let observed: string | null = null;
    for (let i = 0; i < 24; i += 1) {
      observed = await readDoor(page);
      if (observed === expected) return;
      await page.waitForTimeout(SAMPLE_MS);
    }
    fail(step, topic, `expected ${expected}, observed ${observed ?? "none"}`);
  }
  async function enterBench(topic: WorkshopTopic): Promise<void> {
    await button(page, "들어가기").tap({ timeout: 35_000 });
    const bench = button(page, "작업대 열기");
    for (let i = 0; i < 16 && !(await bench.isVisible()); i += 1)
      await touch(0, -42, 560, "bench");
    if (!(await bench.isVisible())) fail("bench", topic, "no workbench button");
    await bench.tap({ timeout: 14_000 });
    await region(page, topic).waitFor({ state: "visible", timeout: 25_000 });
  }
  async function walkToDoor(topic: WorkshopTopic): Promise<void> {
    const info = doorInfo(topic);
    const here = requirePose("walk", topic);
    const fountainZ = map.FOUNTAIN_CENTER.z;
    const crosses = (here.z - fountainZ) * (info.z - fountainZ) < 0;
    const bypassX = (info.x < 0 ? -1 : 1) * (map.FOUNTAIN_COLLISION_HALF + 2.4);
    const side = Math.sign(here.z - fountainZ);
    const clearance = map.FOUNTAIN_COLLISION_HALF + 3;
    const route: [number, number][] = crosses
      ? [
          [bypassX, fountainZ + side * clearance],
          [bypassX, fountainZ - side * clearance],
          [info.x, info.z],
        ]
      : [
          [0, info.z],
          [info.x, info.z],
        ];
    for (const [x, z] of route) await go(x, z, topic);
    await waitForDoor("door", topic);
  }
  async function openWorkshop(topic: WorkshopTopic): Promise<void> {
    try {
      const expected = doorInfo(topic).title;
      if ((await readDoor(page)) !== expected) await walkToDoor(topic);
      await enterBench(topic);
    } catch (error) {
      wrap("open", topic, error);
    }
  }
  async function returnToDoor(topic: WorkshopTopic): Promise<void> {
    try {
      const workbench = page.locator("aside.workbench-panel");
      await workbench.waitFor({ state: "visible", timeout: 10_000 });
      await workbench.getByRole("button", { name: "작업대 닫기" }).tap();
      await workbench.waitFor({ state: "detached", timeout: 10_000 });
      await button(page, "방 나가기").tap();
      await waitForDoor("return", topic);
    } catch (error) {
      wrap("return", topic, error);
    }
  }
  async function reopenWorkshop(topic: WorkshopTopic): Promise<void> {
    try {
      await waitForDoor("reopen", topic);
      await enterBench(topic);
    } catch (error) {
      wrap("reopen", topic, error);
    }
  }
  return { openWorkshop, returnToDoor, reopenWorkshop };
}
