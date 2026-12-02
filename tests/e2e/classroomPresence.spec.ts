import { expect, test, type Page } from "@playwright/test";
import type {
  ClassroomPeer,
  ClassroomSession,
  PlayerPose,
} from "../../src/classroom/classroomContract";
import { observeClassroomPresence } from "./classroomPresenceFrames";
import { finishStudentWelcome } from "./villageTouchStudent";

const previewPort = process.env.BOXCRAFT_E2E_PREVIEW_PORT ?? "4173";
const previewOrigin = `http://127.0.0.1:${previewPort}`;
test.use({ screenshot: "only-on-failure", trace: "off", video: "off" });
type PresenceEvent =
  | { type: "ready"; memberId: string }
  | { type: "peers"; peers: ClassroomPeer[] };

// prettier-ignore
function watchPresence(page: Page) {
  const events: PresenceEvent[] = [];
  let httpPosts = 0;
  page.on("websocket", socket => {
    if (!socket.url().endsWith("/api/classroom/presence")) return;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") return;
      const frame = JSON.parse(payload) as PresenceEvent;
      if (frame.type === "ready" || frame.type === "peers") events.push(frame);
    });
  });
  page.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/classroom/presence") httpPosts++;
  });
  return {
    httpPosts: () => httpPosts,
    readyMembers: () => events.filter(event => event.type === "ready").map(event => event.memberId),
    memberId: () => [...events].reverse().find(event => event.type === "ready")?.memberId,
    latestPeers: () => [...events].reverse().find(event => event.type === "peers")?.peers ?? [],
  };
}

type PresenceWatcher = ReturnType<typeof watchPresence>;
async function expectPeers(presence: PresenceWatcher, ids: string[]) {
  await expect
    .poll(() =>
      presence
        .latestPeers()
        .map((peer) => peer.id)
        .sort(),
    )
    .toEqual([...ids].sort());
}
// prettier-ignore
async function joinStudent(page: Page, className: string, name: string) {
  const presence = watchPresence(page);
  const observation = observeClassroomPresence(page);
  page.once("close", observation.dispose);
  await page.goto("/student/");
  await page.getByRole("button", { name: "시작하기" }).tap();
  await page.getByLabel("학급 이름", { exact: true }).fill(className);
  await page.getByRole("button", { name: "다음", exact: true }).tap();
  await page.getByLabel("이름", { exact: true }).fill(name);
  const responsePromise = page.waitForResponse(item => item.url().endsWith("/api/classroom/join") && item.request().method() === "POST");
  await page.getByRole("button", { name: "선택", exact: true }).tap();
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  const session = (await response.json()) as ClassroomSession;
  await finishStudentWelcome(page);
  const pose = await observation.waitForPose(item => item.area === "village", 20_000);
  return { presence, observation, pose, session };
}
async function joinPresenceStudent(
  page: Page,
  className: string,
  name: string,
  pose: PlayerPose,
) {
  const presence = watchPresence(page);
  await usePreviewPresencePage(page);
  const response = await page.request.post("/api/classroom/join", {
    data: { className, name, avatarId: "robot" },
  });
  expect(response.ok()).toBeTruthy();
  const session = (await response.json()) as ClassroomSession;
  await sendPresencePose(page, session.token, pose);
  return { presence, session };
}
async function usePreviewPresencePage(page: Page) {
  const response = await page.goto("/village-assets/credits.md");
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).origin).toBe(previewOrigin);
}

// prettier-ignore
async function sendPresencePose(page: Page, token: string, pose: PlayerPose) {
  await page.evaluate(
    ({ token, pose }) => new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`ws://${location.host}/api/classroom/presence`);
      let poseSent = false;
      const timer = window.setTimeout(() => reject(new Error("presence pose was not observed")), 10_000);
      const finish = (error?: Error) => { window.clearTimeout(timer); if (error) reject(error); else resolve(); };
      socket.onopen = () => socket.send(JSON.stringify({ type: "auth", token }));
      socket.onmessage = ({ data }) => {
        const frame = JSON.parse(String(data)) as { type: string };
        if (frame.type === "ready") { socket.send(JSON.stringify({ type: "pose", ...pose })); poseSent = true; }
        else if (frame.type === "peers" && poseSent) finish();
        else if (frame.type === "error") finish(new Error("presence authentication failed"));
      };
      socket.onerror = () => finish(new Error("presence connection failed"));
    }),
    { token, pose },
  );
}

// prettier-ignore
async function nudge(page: Page) {
  const joystick = page.getByRole("group", { name: "이동 조이스틱" });
  const box = await joystick.boundingBox();
  expect(box).not.toBeNull();
  const cdp = await page.context().newCDPSession(page);
  const center = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: center.x + 20, y: center.y - 30 }] });
    await page.waitForTimeout(450);
  } finally {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  }
}

test.describe("교실 presence", () => {
  test.skip(({ browserName }) => browserName !== "chromium");
  test("same-room peers use authenticated sockets, isolate other rooms, and reconnect", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const contexts = await Promise.all(
      Array.from({ length: 5 }, () =>
        browser.newContext({
          baseURL: previewOrigin,
          hasTouch: true,
          deviceScaleFactor: 1,
          reducedMotion: "reduce",
        }),
      ),
    );
    let disconnectStudentSocket: (() => Promise<void>) | undefined;
    await contexts[1].routeWebSocket(
      /\/api\/classroom\/presence$/,
      (socket) => {
        disconnectStudentSocket = () =>
          socket.close({ code: 1011, reason: "test disconnect" });
        socket.connectToServer();
      },
    );
    const [teacherA, studentA, studentA2, teacherB, outsider] =
      await Promise.all(contexts.map((context) => context.newPage()));
    const classA = `같${Date.now().toString(36).slice(-6)}`;
    const classB = `다${Date.now().toString(36).slice(-6)}`;
    try {
      const [responseA, responseB] = await Promise.all([
        teacherA.request.post("/api/classroom/create", {
          data: { className: classA, name: "선생", avatarId: "hero" },
        }),
        teacherB.request.post("/api/classroom/create", {
          data: { className: classB, name: "선생", avatarId: "hero" },
        }),
      ]);
      expect(responseA.ok() && responseB.ok()).toBeTruthy();
      const sessionA = (await responseA.json()) as ClassroomSession;
      const sessionB = (await responseB.json()) as ClassroomSession;
      await Promise.all([
        usePreviewPresencePage(teacherA),
        usePreviewPresencePage(teacherB),
      ]);
      const teacherWatchA = watchPresence(teacherA);
      const teacherWatchB = watchPresence(teacherB);
      const first = await joinStudent(studentA, classA, "나래");
      const [second, other] = await Promise.all([
        joinPresenceStudent(studentA2, classA, "도윤", {
          area: "village",
          x: -4,
          z: 1,
          yaw: 0,
        }),
        joinPresenceStudent(outsider, classB, "바다", {
          area: "village",
          x: 4,
          z: 1,
          yaw: 0,
        }),
      ]);
      await expect.poll(() => first.presence.memberId()).toBeTruthy();
      await expect.poll(() => second.presence.memberId()).toBeTruthy();
      await expect.poll(() => other.presence.memberId()).toBeTruthy();
      const studentAId = first.presence.memberId()!;
      const studentA2Id = second.presence.memberId()!;
      await sendPresencePose(teacherA, sessionA.token, {
        area: "village",
        x: -2,
        z: 1,
        yaw: 0,
      });
      await sendPresencePose(teacherB, sessionB.token, {
        area: "village",
        x: 2,
        z: 1,
        yaw: 0,
      });
      const teacherAId = teacherWatchA.memberId()!;
      const teacherBId = teacherWatchB.memberId()!;
      expect(teacherAId && teacherBId).toBeTruthy();
      await nudge(studentA);
      expect(first.observation.lastPose("village")).not.toEqual(first.pose);
      await expectPeers(first.presence, [studentA2Id, teacherAId]);
      await expectPeers(second.presence, [studentAId, teacherAId]);
      await expectPeers(other.presence, [teacherBId]);
      expect([
        teacherWatchA.httpPosts(),
        teacherWatchB.httpPosts(),
        first.presence.httpPosts(),
        second.presence.httpPosts(),
        other.presence.httpPosts(),
      ]).toEqual([0, 0, 0, 0, 0]);
      const previousReadyCount = first.presence.readyMembers().length;
      const disconnect = disconnectStudentSocket;
      expect(disconnect).toBeDefined();
      await disconnect!();
      await expect
        .poll(() => first.presence.readyMembers().slice(previousReadyCount), {
          timeout: 20_000,
        })
        .toContain(studentAId);
      await nudge(studentA);
      const resumedPose = await first.observation.waitForPose(
        (pose) => pose.x !== first.pose.x || pose.z !== first.pose.z,
        20_000,
      );
      await expect
        .poll(() =>
          second.presence.latestPeers().find((peer) => peer.id === studentAId),
        )
        .toMatchObject(resumedPose);
      expect(first.presence.httpPosts()).toBe(0);
    } finally {
      for (const context of contexts)
        await context.close().catch(() => undefined);
    }
  });
});
