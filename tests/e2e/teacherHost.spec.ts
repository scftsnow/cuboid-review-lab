import { allWorkshopsCompleted } from "../fixtures/allWorkshopsCompleted";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import WebSocket from "ws";
import { TOPIC_ORDER } from "../../src/lesson/topics";
import {
  parseInviteEnvelope,
  parseInviteQrUrl,
} from "../../src/classroom/classroomInviteContract";
import { createClassroomAdmission } from "../../src/classroom/server/classroomAdmission";
import { openClassroomStore } from "../../src/classroom/server/classroomStore";
import { readTeacherHostConfig } from "../../src/teacherHost/teacherHostConfig.js";
import { loadTeacherIdentity } from "../../src/teacherHost/teacherIdentity.js";
import { startTeacherHostFixture } from "./teacherHostFixture";

function identityAcl(path: string) {
  const script =
    "$ErrorActionPreference = 'Stop'; $acl = Get-Acl -LiteralPath $env:BOXCRAFT_TEST_IDENTITY_PATH -ErrorAction Stop; $rules = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object { [pscustomobject]@{ sid = $_.IdentityReference.Value; inherited = $_.IsInherited; access = $_.AccessControlType.ToString() } }); [pscustomobject]@{ protected = $acl.AreAccessRulesProtected; rules = $rules } | ConvertTo-Json -Compress";
  // prettier-ignore
  const output = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true, env: { ...process.env, BOXCRAFT_TEST_IDENTITY_PATH: path, PSModulePath: join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "Modules") } }).trim();
  return JSON.parse(output) as {
    protected: boolean;
    rules: { sid: string; inherited: boolean; access: string }[];
  };
}
function inviteFromUrl(url: string) {
  const { envelope } = parseInviteQrUrl(url);
  return parseInviteEnvelope({
    payload: envelope.payload,
    signature: envelope.signature,
  }).invite;
}
// prettier-ignore
async function post(url: string, route: string, body: unknown, origin?: string) { return fetch(new URL(`/api/classroom/${route}`, url), { method: "POST", headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) }); }
// prettier-ignore
async function previewAsset(url: string) { const response = await fetch(url, { signal: AbortSignal.timeout(10_000) }), body = Buffer.from(await response.arrayBuffer()), headers = Object.fromEntries([...response.headers].filter(([name]) => !["content-encoding", "content-length", "transfer-encoding"].includes(name))); return { status: response.status, headers, body }; }
async function launchPort(profile: string) {
  return (
    JSON.parse(await readFile(join(profile, "launch.json"), "utf8")) as {
      studentPort: number;
    }
  ).studentPort;
}
function seedTeacher(profile: string, className: string) {
  const config = readTeacherHostConfig({
    userDataDir: profile,
    resourcesPath: resolve(profile, ".."),
  });
  const store = openClassroomStore(config.dbPath);
  try {
    return createClassroomAdmission(store).create({
      className,
      name: "담임",
      avatarId: "hero",
    });
  } finally {
    store.close();
  }
}
type PresenceFrame = {
  type: string;
  memberId?: string;
  peers?: { id: string }[];
};
async function connectPresence(port: number, token: string) {
  const socket = new WebSocket(
    `ws://127.0.0.1:${port}/api/classroom/presence`,
    { headers: { Origin: "https://scftsnow.github.io" } },
  );
  const frames: PresenceFrame[] = [];
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject);
    socket.on("message", (raw) => {
      const frame = JSON.parse(String(raw)) as PresenceFrame;
      frames.push(frame);
      if (frame.type === "ready") resolve();
    });
    socket.once("open", () =>
      socket.send(JSON.stringify({ type: "auth", token })),
    );
  });
  return {
    frames,
    pose: () =>
      socket.send(
        JSON.stringify({ type: "pose", area: "village", x: 0, z: 2, yaw: 0 }),
      ),
    close: () => socket.close(),
  };
}
test.use({ trace: "off", video: "off" });

test.describe("교사 PC 설치 학급", () => {
  test.skip(({ browserName }) => browserName !== "chromium");
  // prettier-ignore
  test("설치 교사 화면에서 초대 준비·실제 QR 복사·만료 후 링크 제거를 확인한다", async ({ page, context }) => {
    const hosts = await startTeacherHostFixture(); let releaseShare!: () => void, signalShare!: () => void; const gate = new Promise<void>((resolve) => { releaseShare = resolve; }), captured = new Promise<void>((resolve) => { signalShare = resolve; }); let realShare: { state: string; studentUrl: string; qrDataUrl: string } | undefined;
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]); await page.clock.install();
      await page.route("**/api/classroom/share", async (route) => { const response = await route.fetch(), body = await response.json() as typeof realShare; realShare = body; signalShare(); await gate; await route.fulfill({ response, body: JSON.stringify({ ...body, expiresAt: Date.now() + 60_000 }) }); });
      await page.goto(hosts.a.teacherUrl); await page.getByRole("button", { name: /시작|만들기/ }).click(); await page.getByLabel("학급 이름").fill("E2E 교실"); await page.getByRole("button", { name: "다음" }).click(); await page.getByLabel("이름").fill("담임"); await page.getByRole("button", { name: "선택" }).click(); await captured;
      expect(await page.evaluate(async () => (await Promise.all([document.fonts.load('400 16px "Galmuri11"', "학생 초대"), document.fonts.load('700 16px "Galmuri11"', "학생 초대")])).every((faces) => faces.length > 0))).toBe(true); const teacherEntry = await page.evaluate(() => JSON.parse(localStorage.getItem("boxcraft.classroom.teacher.v1") ?? "null") as { token: string } | null);
      expect(teacherEntry?.token).toBeTruthy(); const duplicate = await post(hosts.a.teacherUrl, "create", { className: "E2E 교실", name: "다른 사람", avatarId: "hero" });
      expect(duplicate.status).toBe(409); const reentry = await post(hosts.a.teacherUrl, "create", { className: "E2E 교실", name: "담임", avatarId: "hero", token: teacherEntry?.token });
      expect(reentry.status).toBe(201); expect((await reentry.json() as { token: string }).token).toBe(teacherEntry?.token); const invalidToken = await post(hosts.a.teacherUrl, "create", { className: "E2E 교실", name: "담임", avatarId: "hero", token: "invalid" });
      expect(invalidToken.status).toBe(401);
      await expect(page.getByRole("status")).toContainText("학생 초대를 준비하고 있어요."); releaseShare();
      await expect(page.getByRole("img", { name: "학생 입장 QR 코드" })).toBeInViewport({ ratio: 1 }); const link = page.getByRole("link"); await expect(link).toBeVisible(); const url = await link.getAttribute("href"); expect(realShare?.state).toBe("ready"); expect(url).toBe(realShare?.studentUrl); await expect(page.getByText(/만료 시각:/)).toBeVisible();
      await page.getByRole("button", { name: "초대 링크 복사" }).click(); await expect(page.getByText("초대 링크를 복사했어요.")).toBeVisible(); expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url); await page.clock.fastForward(61_000);
      await expect(page.getByRole("alert")).toHaveText("초대가 만료되었거나 응답을 확인할 수 없어요. 새 초대를 준비해 주세요."); await expect(page.getByRole("link")).toHaveCount(0); await expect(page.getByRole("img")).toHaveCount(0);
    } finally { releaseShare?.(); await hosts.close(); }
  });
  // prettier-ignore
  test("두 설치 신원은 분리되고 각 설치 키 ACL은 실행 계정으로 제한된다", async () => {
    const hosts = await startTeacherHostFixture();
    try {
      const configFor = (profilePath: string) => readTeacherHostConfig({ userDataDir: profilePath, resourcesPath: resolve(profilePath, "..") });
      const aConfig = configFor(hosts.a.profilePath), bConfig = configFor(hosts.b.profilePath);
      expect(aConfig.identityDir).toBe(join(hosts.a.profilePath, "identity")); expect(bConfig.identityDir).toBe(join(hosts.b.profilePath, "identity"));
      const firstIdentity = await loadTeacherIdentity(aConfig.identityDir), secondIdentity = await loadTeacherIdentity(bConfig.identityDir);
      expect(firstIdentity.installationId).not.toBe(secondIdentity.installationId);
      const sid = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], { encoding: "utf8", windowsHide: true }).match(/,"([^"]+)"\s*$/)?.[1];
      expect(sid).toBeTruthy();
      for (const dir of [aConfig.identityDir, bConfig.identityDir]) for (const path of [dir, join(dir, "teacher-identity-v1.json")]) {
        const acl = identityAcl(path); expect(acl.protected).toBe(true); expect(acl.rules).toEqual([{ sid, inherited: false, access: "Allow" }]);
      }
    } finally { await hosts.close(); }
  });
  // prettier-ignore
  test("QR 이어하기, 학급별 진도·작품·presence 격리", async ({ page, context }) => {
    const hosts = await startTeacherHostFixture();
    try {
      const className = "같은이름";
      const teachers = [hosts.a, hosts.b].map((host) => seedTeacher(host.profilePath, className));
      const invites = await Promise.all([hosts.a, hosts.b].map(async (host, i) => {
        const response = await post(host.teacherUrl, "share", { token: teachers[i].token });
        expect(response.ok).toBeTruthy(); return response.json() as Promise<{ state: string; studentUrl: string; qrDataUrl: string }>;
      }));
      expect(invites.map((invite) => invite.state)).toEqual(["ready", "ready"]);
      expect(invites[0].qrDataUrl).toMatch(/^data:image\/png;base64,/);
      const signedA = inviteFromUrl(invites[0].studentUrl), signedB = inviteFromUrl(invites[1].studentUrl);
      expect(signedA.classroomId).not.toBe(signedB.classroomId); expect(signedA.installationId).not.toBe(signedB.installationId);
      expect(signedA.expiresAt).toBeGreaterThan(Date.now());
      const ports = await Promise.all([hosts.a, hosts.b].map((host) => launchPort(host.profilePath)));
      const invite = [signedA, signedB];
      const studentOrigins = new Map([[signedA.origin, ports[0]], [signedB.origin, ports[1]]]);
      let denyProbe = false, attemptedAdmissions = 0;
      await context.route("**/*", async (route) => {
        const requested = new URL(route.request().url());
        if (requested.origin === "https://scftsnow.github.io") {
          const path = requested.pathname.replace(/^\/cuboid-review-lab(?=\/|$)/, "");
          const routedPage = route.request().frame().page();
          try { return await route.fulfill(await previewAsset(new URL(`${path}${requested.search}`, "http://127.0.0.1:4173").href)); } catch (error) { if (!routedPage.isClosed()) throw error; return; }
        }
        const port = studentOrigins.get(requested.origin);
        if (!port) return route.continue();
        if (requested.pathname === "/api/classroom/proof" && denyProbe) {
          denyProbe = false;
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ payload: "tampered", signature: "invalid" }) });
        }
        if (["/api/classroom/join", "/api/classroom/resume"].includes(requested.pathname)) attemptedAdmissions += 1;
        return route.fulfill({ response: await route.fetch({
          url: new URL(`${requested.pathname}${requested.search}`, `http://127.0.0.1:${port}`).href,
          headers: { ...route.request().headers(), origin: "https://scftsnow.github.io" },
        }) });
      });
      await page.goto(invites[0].studentUrl); await expect(page.getByRole("heading", { name: "박스크래프트" })).toBeVisible(); await expect(page.getByRole("dialog")).toHaveCount(0); await page.getByRole("button", { name: "시작하기" }).click();
      await expect(page.getByLabel("이름")).toBeVisible();
      await page.getByLabel("이름").fill("학생A");
      const [joinResponse] = await Promise.all([
        page.waitForResponse((response) => response.url().endsWith("/api/classroom/join") && response.request().method() === "POST"),
        page.getByRole("button", { name: "입장", exact: true }).click(),
      ]);
      expect(joinResponse.ok()).toBeTruthy();
      await expect(page.getByText(`${className} 학급 초대를 확인했어요.`)).toHaveCount(0);
      const first = await joinResponse.json() as { id: string; token: string; role: string; className: string };
      const savedStudent = await page.evaluate(({ installationId, classroomId }) => JSON.parse(localStorage.getItem(`boxcraft.classroom.student.scope.v1.${installationId}.${classroomId}`) ?? "null") as { memberId?: string } | null, { installationId: signedA.installationId, classroomId: signedA.classroomId });
      expect(savedStudent?.memberId).toBe(first.id); await page.close();
      const studentShare = await post(hosts.a.teacherUrl, "share", { token: first.token }); expect(studentShare.status).toBe(200); expect(await studentShare.json()).toMatchObject({ state: "unavailable", code: "CLASSROOM_FORBIDDEN" });
      const join = (index: number, name: string) => post(`http://127.0.0.1:${ports[index]}`, "join", { inviteCode: invite[index].inviteCode, name, avatarId: "hero" }, "https://scftsnow.github.io");
      const secondResponse = await join(0, "학생A2"), otherResponse = await join(1, "학생B");
      expect(secondResponse.ok && otherResponse.ok).toBeTruthy();
      const second = await secondResponse.json() as typeof first, other = await otherResponse.json() as typeof first;
      expect(first.role).toBe("student"); expect(first.className).toBe(other.className); expect(first.id).not.toBe(other.id);
      const resumed = await post(`http://127.0.0.1:${ports[0]}`, "resume", { inviteCode: signedA.inviteCode, token: first.token, memberId: first.id }, "https://scftsnow.github.io");
      expect(resumed.ok).toBeTruthy(); expect((await resumed.json() as typeof first).id).toBe(first.id);
      const workshops = TOPIC_ORDER.map((topicId, index) => ({ topicId, stepId: index === 0 ? "solid-intro" : null, confirmedQuizIds: [] }));
      expect((await post(`http://127.0.0.1:${ports[0]}`, "progress-update", { token: first.token, workshops }, "https://scftsnow.github.io")).ok).toBeTruthy();
      const progressA = await (await post(hosts.a.teacherUrl, "progress-read", { token: teachers[0].token })).json() as { students: { id: string; workshops: unknown[] }[] };
      const progressB = await (await post(hosts.b.teacherUrl, "progress-read", { token: teachers[1].token })).json() as { students: { id: string }[] };
      expect(progressA.students.map(({ id }) => id).sort()).toEqual([first.id, second.id].sort());
      expect(progressA.students.find(({ id }) => id === first.id)?.workshops[0]).toMatchObject({ topicId: "SOLID", stepId: "solid-intro" });
      expect(progressB.students.map(({ id }) => id)).toEqual([other.id]);
      expect((await post(`http://127.0.0.1:${ports[0]}`, "progress-update", { token: first.token, workshops: allWorkshopsCompleted() }, "https://scftsnow.github.io")).ok).toBeTruthy(); const part = { id: "box-a", dimensions: { width: 1, height: 2, depth: 1 } };
      const saved = await post(`http://127.0.0.1:${ports[0]}`, "work-register", { token: first.token, title: "첫 작품", parts: [part], placements: [{ id: "place-a", partId: part.id, position: { x: 0, y: 0, z: 0 }, rotation: 0 }] }, "https://scftsnow.github.io");
      expect(saved.ok).toBeTruthy(); const work = await saved.json() as { workId: string; title: string };
      const listed = await (await post(hosts.a.teacherUrl, "work-list", { token: teachers[0].token })).json() as { works: { workId: string; title: string }[] };
      expect(listed.works).toContainEqual(expect.objectContaining({ workId: work.workId, title: "첫 작품" }));
      const foreign = await post(`http://127.0.0.1:${ports[1]}`, "work-detail", { token: other.token, workId: work.workId }, "https://scftsnow.github.io");
      expect(foreign.status).toBe(401);
      const sockets = await Promise.all([connectPresence(ports[0], first.token), connectPresence(ports[0], second.token), connectPresence(ports[1], other.token)]);
      try {
        sockets.forEach((socket) => socket.pose());
        await expect.poll(() => sockets[1].frames.filter((frame) => frame.type === "peers").at(-1)?.peers?.map(({ id }) => id)).toContain(first.id);
        await expect.poll(() => sockets[2].frames.filter((frame) => frame.type === "peers").at(-1)?.peers?.map(({ id }) => id)).not.toContain(first.id);
      } finally { sockets.forEach((socket) => socket.close()); }

      const teacherPage = await context.newPage(); await teacherPage.goto(hosts.a.teacherUrl);
      await teacherPage.evaluate((entry) => localStorage.setItem("boxcraft.classroom.teacher.v1", JSON.stringify(entry)), {
        className: teachers[0].className,
        token: teachers[0].token,
        ...teachers[0].profile,
      });
      await teacherPage.close(); await hosts.a.close(); const restarted = await hosts.a.reopen();
      try {
        const restartedTeacher = await context.newPage();
        const [response] = await Promise.all([
          restartedTeacher.waitForResponse((item) => item.url().endsWith("/api/classroom/share") && item.request().method() === "POST"),
          restartedTeacher.goto(restarted.teacherUrl),
        ]);
        expect(response.ok()).toBeTruthy(); const nextInvite = await response.json() as { state: string; studentUrl: string; qrDataUrl: string };
        const next = inviteFromUrl(nextInvite.studentUrl);
        expect(nextInvite.state).toBe("ready"); expect(next.classroomId).toBe(signedA.classroomId); expect(next.installationId).toBe(signedA.installationId); expect(next.runId).not.toBe(signedA.runId); expect(nextInvite.studentUrl).not.toBe(invites[0].studentUrl);
        expect(hosts.b.readState().state).toBe("ready");
        await expect(restartedTeacher.getByRole("img", { name: "학생 입장 QR 코드" })).toBeVisible(); await expect(restartedTeacher.getByRole("link")).toHaveAttribute("href", nextInvite.studentUrl);
        await expect(restartedTeacher.getByLabel("학급 이름")).toHaveCount(0);
        const resumePage = await context.newPage(); await resumePage.goto(nextInvite.studentUrl); await resumePage.getByRole("button", { name: "시작하기" }).click(); await expect(resumePage.getByRole("button", { name: "이어하기" })).toBeVisible();
        const [resumeResponse] = await Promise.all([
          resumePage.waitForResponse((item) => item.url().endsWith("/api/classroom/resume") && item.request().method() === "POST"),
          resumePage.getByRole("button", { name: "이어하기" }).click(),
        ]);
        expect(resumeResponse.ok()).toBeTruthy(); expect((await resumeResponse.json() as typeof first).id).toBe(first.id);
        const retainedProgress = await (await post(restarted.teacherUrl, "progress-read", { token: teachers[0].token })).json() as typeof progressA;
        expect(retainedProgress.students.map(({ id }) => id)).toContain(first.id);
        const retainedWorks = await (await post(restarted.teacherUrl, "work-list", { token: teachers[0].token })).json() as typeof listed;
        expect(retainedWorks.works).toContainEqual(expect.objectContaining({ workId: work.workId }));
        await resumePage.close();
        const badResponse = await post(restarted.teacherUrl, "share", { token: teachers[0].token });
        expect(badResponse.ok).toBeTruthy(); const badInvite = await badResponse.json() as { studentUrl: string };
        const before = attemptedAdmissions; denyProbe = true;
        const badPage = await context.newPage(); await badPage.goto(badInvite.studentUrl);
        await expect(badPage.getByRole("alert")).toBeVisible(); expect(attemptedAdmissions).toBe(before);
        await badPage.close();
        await restartedTeacher.close();
      } finally { await restarted.close(); }
    } finally { await hosts.close(); }
  });
});
