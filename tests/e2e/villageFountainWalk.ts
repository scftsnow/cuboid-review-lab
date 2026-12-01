import { expect, type CDPSession, type Page } from "@playwright/test";
import {
  FOUNTAIN_CENTER,
  FOUNTAIN_COLLISION_HALF,
  workshopDoors,
} from "../../src/village/villageBuildings";
import { VILLAGE_WALK_SPEED } from "../../src/village/villageMotion";
import { observeClassroomPresence } from "./classroomPresenceFrames";

type Pose = { x: number; z: number; yaw: number };
type PresenceObservation = ReturnType<typeof observeClassroomPresence>;
export type VillagePose = {
  current: Pose | null;
  waitForVillagePresence(after?: Pose | null): Promise<Pose>;
  dispose(): void;
};
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

export function observeVillagePose(page: Page): VillagePose {
  let observation: PresenceObservation = observeClassroomPresence(page);
  let disposed = false;
  const poseRef = {
    get current() {
      const pose = observation.lastPose("village");
      return pose ? { x: pose.x, z: pose.z, yaw: pose.yaw } : null;
    },
    set current(value: Pose | null) {
      if (value !== null || disposed) return;
      observation.dispose();
      observation = observeClassroomPresence(page);
    },
    async waitForVillagePresence(after: Pose | null = null) {
      const pose = await observation.waitForPose(
        (candidate) =>
          candidate.area === "village" &&
          (!after ||
            candidate.x !== after.x ||
            candidate.z !== after.z ||
            candidate.yaw !== after.yaw),
        4_000,
      );
      return { x: pose.x, z: pose.z, yaw: pose.yaw };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observation.dispose();
      page.off("close", poseRef.dispose);
    },
  };
  page.once("close", poseRef.dispose);
  return poseRef;
}

async function dragJoystick(
  page: Page,
  cdp: CDPSession,
  dx: number,
  dy: number,
  wait: number,
) {
  const stick = page.getByRole("group", { name: "이동 조이스틱" });
  const box = (await stick.boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [center],
  });
  try {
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
}

async function goTo(
  page: Page,
  cdp: CDPSession,
  poseRef: VillagePose,
  [x, z]: [number, number],
  {
    near,
    action,
    preciseWaypoints = false,
  }: {
    near: number;
    action: string;
    preciseWaypoints?: boolean;
  },
) {
  for (let i = 0; i < 42; i += 1) {
    if (await button(page, action).isVisible()) return;
    const here = poseRef.current ?? (await poseRef.waitForVillagePresence());
    if (!here) {
      await page.waitForTimeout(260);
      continue;
    }
    const [dx, dz] = [x - here.x, z - here.z];
    const distance = Math.hypot(dx, dz);
    if (distance < near) return;
    const heading = Math.atan2(dx, dz);
    const error = Math.atan2(
      Math.sin(heading - here.yaw),
      Math.cos(heading - here.yaw),
    );
    if (Math.abs(error) > 0.15) {
      const strength = Math.abs(error) < 0.35 ? 16 : 37;
      const wait = Math.min(
        630,
        Math.max(100, (Math.abs(error) / 2.7) * 1000 + 65),
      );
      await dragJoystick(page, cdp, error > 0 ? -strength : strength, 0, wait);
    } else if (preciseWaypoints && distance < 5) {
      await dragJoystick(page, cdp, 0, -20, 175);
    } else {
      const wait = Math.min(
        1050,
        Math.max(125, ((distance - 0.18) / VILLAGE_WALK_SPEED) * 1000 + 45),
      );
      await dragJoystick(page, cdp, 0, -42, wait);
    }
    if (preciseWaypoints) await poseRef.waitForVillagePresence(here);
    else await page.waitForTimeout(260);
  }
  throw new Error(
    `Could not reach ${x}, ${z} from ${JSON.stringify(poseRef.current)}`,
  );
}
export function workshopWaypoints(
  here: Pose,
  destination: { x: number; z: number },
): [number, number][] {
  const fountainZ = FOUNTAIN_CENTER.z;
  const crossesPlaza = (here.z - fountainZ) * (destination.z - fountainZ) < 0;
  const bypassX =
    (destination.x < 0 ? -1 : 1) * (FOUNTAIN_COLLISION_HALF + 2.4);
  const side = Math.sign(here.z - fountainZ);
  const turnClearance = FOUNTAIN_COLLISION_HALF + 3;
  const route: [number, number][] = crossesPlaza
    ? [
        [bypassX, fountainZ + side * turnClearance],
        [bypassX, fountainZ - side * turnClearance],
      ]
    : [[0, destination.z]];
  return [...route, [destination.x, destination.z]];
}

export async function walkToFirstWorkshop(
  page: Page,
  cdp: CDPSession,
  poseRef: VillagePose,
) {
  const here = poseRef.current ?? (await poseRef.waitForVillagePresence());
  const door = workshopDoors().find(({ topicId }) => topicId === "SOLID");
  if (!here || !door) throw new Error("FIRST_WORKSHOP_ROUTE_UNAVAILABLE");
  const waypoints = workshopWaypoints(here, {
    x: door.x,
    z: door.z + 1.8,
  });
  for (const [index, point] of waypoints.entries()) {
    await goTo(page, cdp, poseRef, point, {
      near: index === waypoints.length - 1 ? 1.35 : 2.1,
      action: "들어가기",
      preciseWaypoints: true,
    });
  }
  await button(page, "들어가기").tap();
}

export async function walkFountain(
  page: Page,
  cdp: CDPSession,
  poseRef: VillagePose,
  action: string,
) {
  if (await button(page, action).isVisible()) return;
  const here = poseRef.current ?? (await poseRef.waitForVillagePresence());
  if (!here) throw new Error("FOUNTAIN_POSE_MISSING");
  const { x, z } = FOUNTAIN_CENTER;
  const side = here.z >= z ? 1 : -1;
  const approachZ = z + side * (FOUNTAIN_COLLISION_HALF + 0.55);
  await goTo(page, cdp, poseRef, [x, approachZ], { near: 0.65, action });
  await expect(
    button(page, action),
    `분수대 도착 위치 ${JSON.stringify(poseRef.current)}`,
  ).toBeVisible();
}
