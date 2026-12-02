import { verifyFacesWorkshopFlow } from "./villageFacesWorkshopFlow";
import { expect, test, type Page } from "@playwright/test";
import { Mesh, Vector3 } from "three";
import { verifySketchWorkshopFlow } from "./villageSketchWorkshopFlow";
import { progressStorageKey } from "../../src/progress/progressStorageKey";
import { findRewardRuleByTopic } from "../../src/progress/workshopRewardRules";
import { createVillageCamera } from "../../src/village/villageCamera";
import {
  canWalkInRoom,
  createWorkshopRoom,
  nearBench,
  nearRoomExit,
} from "../../src/village/workshopRoom";
import {
  activeMemberId,
  verifyNetWorkshopFlow,
} from "./villageNetWorkshopFlow";
import {
  createVillageTouchStudent,
  finishStudentWelcome,
  type VillageTouchStudent,
  type WorkshopTopic,
} from "./villageTouchStudent";
import { observeClassroomPresence } from "./classroomPresenceFrames";
test.use({
  reducedMotion: "reduce",
  viewport: { width: 1024, height: 768 },
  deviceScaleFactor: 1,
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});
test.skip(({ browserName }) => browserName !== "chromium", "CDP only");
test.setTimeout(300_000);
type Student = VillageTouchStudent;
type Run = (page: Page, memberId: string) => Promise<void>;
function door(order: number, title: string, step: string) {
  return { label: order + "번 · " + title, title, step };
}
const DOORS = {
  SOLID: door(1, "직육면체와 정육면체", "solid-intro"),
  SKETCH: door(2, "겨냥도", "sketch-full"),
  FACES: door(3, "면의 성질", "faces-select"),
  "NET-C": door(4, "정육면체 전개도", "net-c-build"),
  "NET-R": door(5, "직육면체 전개도", "net-r-build"),
} as const;
function quizIds(topic: WorkshopTopic): string[] {
  if (topic === "FACES") return ["faces-base-check", "faces-relation-check"];
  const prefix = topic.toLowerCase();
  return [prefix + "-partial-check", prefix + "-full-check"];
}
const MEMBER_REWARD_KEY = "boxcraft.workshop.rewards.v1.member.";
const rewardIds = (topic: WorkshopTopic) =>
  findRewardRuleByTopic(topic)?.parts.map((part) => part.id) ?? [];
async function expectRewards(page: Page, id: string, want: readonly string[]) {
  const ids = await page.evaluate((k) => {
    const v: unknown = JSON.parse(localStorage.getItem(k) ?? "[]")?.rewardIds;
    return Array.isArray(v)
      ? v.filter((reward): reward is string => typeof reward === "string")
      : [];
  }, MEMBER_REWARD_KEY + id);
  expect(ids, "reward count").toHaveLength(want.length);
  expect([...new Set(ids)].sort(), "reward IDs").toEqual([...want].sort());
}
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const region = (page: Page, topic: WorkshopTopic) =>
  page.locator(
    topic === "SOLID"
      ? "aside.workbench-panel"
      : `section[aria-label="주제 학습"][data-topic="${topic}"]`,
  );
// prettier-ignore
const openWorkshop = (student: Student, topic: WorkshopTopic) =>
  expect(() => student.openWorkshop(topic)).toPass({ timeout: 150_000, intervals: [1000, 2000, 5000] });
async function expectResumed(
  page: Page,
  student: Student,
  topic: WorkshopTopic,
  memberId: string,
): Promise<void> {
  const presence = observeClassroomPresence(page);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    await button(page, "시작하기").tap();
    const className = page.getByLabel("학급 이름", { exact: true });
    expect(await className.inputValue()).toBeTruthy();
    await button(page, "다음").tap();
    const name = page.getByLabel("이름", { exact: true });
    expect(await name.inputValue()).toBeTruthy();
    await button(page, "선택").tap();
    await finishStudentWelcome(page);
    expect((await activeMemberId(page)) === memberId, "member").toBe(true);
    const joystick = page.getByRole("group", { name: "이동 조이스틱" });
    await joystick.waitFor({ timeout: 35_000 });
    await presence.waitForPose((pose) => pose.area === "village", 35_000);
    await openWorkshop(student, topic);
    const activity = region(page, topic);
    await expect(activity).toHaveAttribute("data-step", DOORS[topic].step);
    await expect(activity.getByTestId("topic-complete")).toBeVisible();
    if (topic === "SOLID") {
      await presence.waitForPose((pose) => pose.area === "workshop", 35_000);
    } else {
      await student.returnToDoor(topic);
      await presence.waitForPose((pose) => pose.area === "village", 35_000);
      await student.reopenWorkshop(topic);
    }
    const saved = await page.evaluate(
      (key) => localStorage.getItem(key) ?? "",
      progressStorageKey(memberId),
    );
    expect(saved.includes(topic), "topic").toBe(true);
    for (const q of quizIds(topic)) expect(saved.includes(q), q).toBe(true);
    await expectRewards(page, memberId, rewardIds(topic));
  } finally {
    presence.dispose();
  }
}
async function scenario(page: Page, topic: WorkshopTopic, run: Run) {
  const student = await createVillageTouchStudent(page);
  const memberId = await activeMemberId(page);
  await expectRewards(page, memberId, []);
  await openWorkshop(student, topic);
  await expect(page.locator("aside.workbench-panel")).toBeInViewport();
  await run(page, memberId);
  await expectRewards(page, memberId, rewardIds(topic));
  await student.returnToDoor(topic);
  await student.reopenWorkshop(topic);
  const step = DOORS[topic].step;
  await expect(region(page, topic)).toHaveAttribute("data-step", step);
  await expectResumed(page, student, topic, memberId);
}
async function sketchFlow(page: Page, memberId: string) {
  await verifySketchWorkshopFlow(page, () => expectRewards(page, memberId, []));
}
async function facesFlow(page: Page, memberId: string) {
  await verifyFacesWorkshopFlow(page, () => expectRewards(page, memberId, []));
}
const flows: Record<Exclude<WorkshopTopic, "SOLID">, Run> = {
  SKETCH: sketchFlow,
  FACES: facesFlow,
  "NET-C": (page, id) => verifyNetWorkshopFlow(page, "NET-C", id),
  "NET-R": (page, id) => verifyNetWorkshopFlow(page, "NET-R", id),
};
for (const [topic, run] of Object.entries(flows))
  test(`${topic} 공방 활동과 복습`, ({ page }) =>
    scenario(page, topic as WorkshopTopic, run));
// prettier-ignore
async function createNodeWorkshopRoom() {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  if (!previous) Object.defineProperty(globalThis,"document",{configurable:true,value:{getElementById:()=>({dataset:{role:"student"}}),createElementNS:()=>{let load:(()=>void)|undefined;return{addEventListener:(type:string,cb:()=>void)=>{if(type==="load")load=cb;},removeEventListener(){},set src(_:string){queueMicrotask(()=>load?.());},width:1,height:1};}}});
  try { return await createWorkshopRoom(); }
  finally { if (previous) Object.defineProperty(globalThis,"document",previous); else Reflect.deleteProperty(globalThis,"document"); }
}
test("공방 방은 올라간 벽과 닫힌 천장을 유지한다", async () => {
  const { scene, dispose } = await createNodeWorkshopRoom();
  try {
    scene.updateMatrixWorld(true);
    const points: { x: number; y: number; z: number }[] = [];
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const position = object.geometry.getAttribute("position");
      for (let index = 0; index < position.count; index += 1) {
        const point = object.localToWorld(
          new Vector3(
            position.getX(index),
            position.getY(index),
            position.getZ(index),
          ),
        );
        points.push({ x: point.x, y: point.y, z: point.z });
      }
    });
    expect(
      points.some(
        (p) =>
          Math.abs(p.y - 6.4) < 0.01 &&
          Math.abs(p.x) > 5.6 &&
          Math.abs(p.z) > 5.6,
      ),
    ).toBe(true);
    expect(
      points.some(
        (p) => p.y > 6.6 && Math.abs(p.x) > 5.6 && Math.abs(p.z) > 5.6,
      ),
    ).toBe(true);
    expect(
      points.some(
        (p) => p.y > 6.3 && Math.abs(p.z + 5.5) < 0.3 && Math.abs(p.x) > 5.6,
      ),
    ).toBe(true);
    expect(
      points.some(
        (p) =>
          p.y > 6.3 &&
          Math.abs(Math.abs(p.x) - 5.5) < 0.3 &&
          Math.abs(p.z) > 5.4,
      ),
    ).toBe(true);
    const camera = createVillageCamera();
    camera.update(new Vector3(0, 0, 4), Math.PI, "room", 1);
    expect(camera.camera.position.y).toBeLessThan(6.4);
    expect([4.45, 3, 2, 1, 0, -0.5].every((z) => canWalkInRoom(0, z))).toBe(
      true,
    );
    expect(nearBench(0, -0.5)).toBe(true);
    expect(nearRoomExit(0, 4.45)).toBe(true);
  } finally {
    dispose();
  }
});
test("공방 방 나가기는 기존 버튼 하나로 나온 문으로 돌아간다", async ({
  page,
}) => {
  const student = await createVillageTouchStudent(page);
  await openWorkshop(student, "NET-C");
  await expect(page.locator("aside.workbench-panel")).toBeInViewport();
  await expect(button(page, "방 나가기")).toHaveCount(0);
  await button(page, "작업대 닫기").tap();
  const exit = button(page, "방 나가기");
  await expect(exit).toHaveCount(1);
  await expect(page.getByRole("button", { name: /나가기/ })).toHaveCount(1);
  await expect(
    page.locator(".village").getByText(/나가려면|나가기 위해|나가기 버튼/),
  ).toHaveCount(0);
  await exit.tap();
  await expect(page.locator(".village-action span")).toHaveText(
    DOORS["NET-C"].label,
  );
  await student.reopenWorkshop("NET-C");
  await expect(region(page, "NET-C")).toHaveAttribute(
    "data-step",
    "net-c-intro",
  );
});
// prettier-ignore
test("WV: 다섯 문 접근과 공방 복귀", async ({ page }) => {
  const student = await createVillageTouchStudent(page);
  for (const topic of Object.keys(DOORS) as WorkshopTopic[]) {
    await openWorkshop(student, topic);
    await expect(region(page, topic)).toContainText(DOORS[topic].title);
    await student.returnToDoor(topic);
    await expect(page.locator(".village-action span")).toHaveText(DOORS[topic].label);
  }
});
