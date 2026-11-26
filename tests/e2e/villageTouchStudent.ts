import type { CDPSession, Locator, Page } from "@playwright/test";

export type WorkshopTopic = "SOLID" | "SKETCH" | "FACES" | "NET-C" | "NET-R";

export type VillageTouchStudent = {
  openWorkshop(topic: WorkshopTopic): Promise<void>;
  returnToDoor(topic: WorkshopTopic): Promise<void>;
  reopenWorkshop(topic: WorkshopTopic): Promise<void>;
};

type Pose = { x: number; z: number; yaw: number };
type Door = { title: string; x: number; z: number };

const SAMPLE_MS = 260;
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
  page.locator(`section[aria-label=\"주제 학습\"][data-topic=\"${topic}\"]`);

// prettier-ignore
function fail(stage: string, topic: WorkshopTopic | undefined, reason: string): never {
  const suffix = `${topic ? ` topic=${topic}` : ""}${reason ? `: ${reason}` : ""}`;
  const error = new Error(`VILLAGE_TOUCH_ROUTE_FAILED at ${stage}${suffix}`) as Error & { code: string };
  error.code = "VILLAGE_TOUCH_ROUTE_FAILED";
  throw error;
}

// prettier-ignore
function wrap(stage: string, topic: WorkshopTopic | undefined, error: unknown): never {
  if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "VILLAGE_TOUCH_ROUTE_FAILED") throw error;
  fail(stage, topic, error instanceof Error ? error.message : String(error));
}

// prettier-ignore
function doorInfo(topic: WorkshopTopic): Door { const info = DOORS[topic]; if (!info) fail("topic", topic, "unknown workshop topic"); return info; }

export async function createVillageTouchStudent(
  page: Page,
): Promise<VillageTouchStudent> {
  page.setDefaultTimeout(45_000);
  let pose: Pose | null = null;
  const className = `검${Date.now().toString(36).slice(-7)}`;

  page.on("request", (request) => {
    if (
      request.method() !== "POST" ||
      !request.url().endsWith("/api/classroom/presence")
    )
      return;
    try {
      const body = request.postDataJSON() as Record<string, unknown> | null;
      if (
        body?.area === "village" &&
        typeof body.x === "number" &&
        typeof body.z === "number" &&
        typeof body.yaw === "number" &&
        Number.isFinite(body.x) &&
        Number.isFinite(body.z) &&
        Number.isFinite(body.yaw)
      )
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

  // prettier-ignore
  function requirePose(stage: string, topic?: WorkshopTopic): Pose { if (!pose) fail(stage, topic, "no live village presence"); return pose; }

  async function touch(
    dx: number,
    dy: number,
    wait: number,
    stage: string,
    topic?: WorkshopTopic,
  ) {
    const box = await joystick.boundingBox();
    if (!box) fail(stage, topic, "joystick unavailable");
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
    await page.waitForTimeout(SAMPLE_MS);
  }

  // prettier-ignore
  async function go(x: number, z: number, topic: WorkshopTopic) {
    for (let i = 0; i < 26; i += 1) {
      const here = requirePose("walk", topic);
      const dx = x - here.x, dz = z - here.z, distance = Math.hypot(dx, dz);
      if (distance < 0.62) return;
      const heading = Math.atan2(dx, dz);
      const error = Math.atan2(Math.sin(heading - here.yaw), Math.cos(heading - here.yaw));
      if (Math.abs(error) > 0.15) {
        const strength = Math.abs(error) < 0.35 ? 16 : 37;
        await touch(error > 0 ? -strength : strength, 0, Math.min(630, Math.max(100, Math.abs(error) / 2.7 * 1000 + 65)), "walk", topic);
      } else {
        await touch(0, -42, Math.min(1050, Math.max(210, (distance - 0.18) / 4 * 1000 + 45)), "walk", topic);
      }
    }
    fail("walk", topic, `could not reach ${x}, ${z} from ${JSON.stringify(pose)}`);
  }

  // prettier-ignore
  async function waitForDoor(stage: string, topic: WorkshopTopic) {
    const expected = doorInfo(topic).title;
    let observed: string | null = null;
    for (let i = 0; i < 24; i += 1) {
      observed = (await actionLabel(page).textContent())?.trim() ?? null;
      if (observed === expected) return;
      await page.waitForTimeout(SAMPLE_MS);
    }
    fail(stage, topic, `expected ${expected}, observed ${observed ?? "none"}`);
  }

  // prettier-ignore
  async function enterBench(topic: WorkshopTopic) {
    await button(page, "들어가기").tap({ timeout: 35_000 });
    const bench = button(page, "작업대 열기");
    for (let i = 0; i < 16 && !(await bench.isVisible()); i += 1) await touch(0, -42, 560, "bench", topic);
    if (!(await bench.isVisible())) fail("bench", topic, "workbench button not visible");
    await bench.tap({ timeout: 14_000 });
    await region(page, topic).waitFor({ state: "visible", timeout: 25_000 });
  }

  // prettier-ignore
  async function walkToDoor(topic: WorkshopTopic) {
    const info = doorInfo(topic);
    const here = requirePose("walk", topic);
    if (Math.abs(here.x) > 1) await go(0, here.z, topic);
    await go(requirePose("walk", topic).x, info.z, topic);
    await go(info.x, info.z, topic);
    await waitForDoor("door", topic);
  }

  async function openWorkshop(topic: WorkshopTopic) {
    try {
      const expected = doorInfo(topic).title;
      const current = (await actionLabel(page).textContent())?.trim();
      if (current !== expected) await walkToDoor(topic);
      await enterBench(topic);
    } catch (error) {
      wrap("open", topic, error);
    }
  }

  async function returnToDoor(topic: WorkshopTopic) {
    try {
      doorInfo(topic);
      const workbench = region(page, topic);
      await workbench.waitFor({ state: "visible", timeout: 10_000 });
      await workbench.getByRole("button", { name: "지도로 돌아가기" }).tap();
      await workbench.waitFor({ state: "detached", timeout: 10_000 });
      await waitForDoor("return", topic);
    } catch (error) {
      wrap("return", topic, error);
    }
  }

  async function reopenWorkshop(topic: WorkshopTopic) {
    try {
      await waitForDoor("reopen", topic);
      await enterBench(topic);
    } catch (error) {
      wrap("reopen", topic, error);
    }
  }

  return { openWorkshop, returnToDoor, reopenWorkshop };
}
