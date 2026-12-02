import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  _electron as electron,
  chromium,
  type BrowserContext,
  type ElectronApplication,
  type Page,
} from "playwright";
import { parseProofEnvelope } from "../../src/classroom/classroomInviteContract";
import { STUDENT_PAGE_URL } from "../../src/teacherHost/teacherHostConfig.js";
import { loadTeacherIdentity } from "../../src/teacherHost/teacherIdentity.js";

// prettier-ignore
const previewOrigin = process.env.BOXCRAFT_E2E_PREVIEW_ORIGIN ?? "http://127.0.0.1:4173";
// prettier-ignore
const startupTimeouts = { launch: 15_000, initial: 10_000, restart: 60_000 }, closeTimeouts = { startupFailure: 1_000, graceful: 60_000, emergency: 3_000 };
// prettier-ignore
const applicationPath = resolve(process.env.BOXCRAFT_E2E_TEACHER_HOST_APP ?? join(process.cwd(), "work/teacher-host-build/win-unpacked/Boxcraft Teacher.exe"));

// prettier-ignore
type HostHandle = { teacherUrl: string; profilePath: string; instanceId: string; pid: number; readState(): { state: "ready" | "stopped" }; close(): Promise<void>; reopen(): Promise<HostHandle> };
// prettier-ignore
type Fixture = { a: HostHandle; b: HostHandle; close(): Promise<void> };
// prettier-ignore
type Profile = { path: string; configPath: string; teacherPort: number; studentPort: number; candidateOrigin: string; instanceId: string; app: ElectronApplication | null; child: ReturnType<ElectronApplication["process"]> | null };
// prettier-ignore
type StartupDiagnostics = { failure: string | null; lifecycle: string[] };

const forcedCloseProfiles = new WeakSet<Profile>();

// prettier-ignore
async function availablePorts(count: number, ports?: number[]): Promise<number[]> {
  const servers = Array.from({ length: count }, () => createServer());
  try {
    await Promise.all(servers.map((server, index) => new Promise<void>((ok, fail) => { server.once("error", fail); server.listen(ports?.[index] ?? 0, "127.0.0.1", ok); })));
    return servers.map((server) => {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Could not reserve teacher host ports");
      return address.port;
    });
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((done) => server.listening ? server.close(() => done()) : done())));
  }
}

// prettier-ignore
function processExists(pid: number | undefined): boolean { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code !== "ESRCH"; } }

// prettier-ignore
async function waitForListener(url: string, child: ReturnType<ElectronApplication["process"]>, diagnostics: StartupDiagnostics, stage: string, timeoutMs = startupTimeouts.initial, lifecyclePath?: string) { const deadline = Date.now() + timeoutMs; while (Date.now() < deadline) { if (child.exitCode !== null || child.signalCode !== null) { if (lifecyclePath) await readLifecycle(lifecyclePath, diagnostics); throw new Error(startupFailure(diagnostics, stage, child.exitCode)); } try { if ((await fetch(url, { signal: AbortSignal.timeout(500) })).ok) return; } catch {} await new Promise((done) => setTimeout(done, 200)); } if (lifecyclePath) await readLifecycle(lifecyclePath, diagnostics); throw new Error(startupFailure(diagnostics, stage, child.exitCode)); }

// prettier-ignore
function startupFailure(diagnostics: StartupDiagnostics, stage: string, exitCode?: number | null): string { const cause = diagnostics.failure ?? `TEACHER_HOST_STARTUP_FAILED stage=${stage} code=TEACHER_HOST_START_FAILED`; const exit = exitCode === undefined ? "" : ` processExitCode=${exitCode ?? "running"}`; const lifecycle = diagnostics.lifecycle.slice(-4).join(",") || "none"; return `${cause}${exit} lifecycle=${lifecycle}`; }

// prettier-ignore
async function readLifecycle(path: string, diagnostics: StartupDiagnostics) { try { const lines = (await readFile(path, "utf8")).split(/\r?\n/); for (const line of lines) { const failure = /^TEACHER_HOST_STARTUP_FAILED stage=(configuration|host|window) code=([A-Za-z0-9_-]{1,96})$/.exec(line); if (failure) diagnostics.failure = line; const phase = /^TH_LIFECYCLE ([a-z-]+) ([0-9]+(?:\.[0-9]+)?)$/.exec(line); if (phase) diagnostics.lifecycle.push(`${phase[1]}:${phase[2]}`); } } catch {} }

// prettier-ignore
function observeStartup(app: ElectronApplication): StartupDiagnostics { const diagnostics: StartupDiagnostics = { failure: null, lifecycle: [] }; app.on("console", (message) => { const value = message.text(); const failure = /^TEACHER_HOST_STARTUP_FAILED stage=(configuration|host|window) code=([A-Za-z0-9_-]{1,96})$/.exec(value); if (failure) diagnostics.failure = value; const lifecycle = /^TH_LIFECYCLE ([a-z-]+) ([0-9]+(?:\.[0-9]+)?)$/.exec(value); if (lifecycle) diagnostics.lifecycle.push(`${lifecycle[1]}:${lifecycle[2]}`); }); return diagnostics; }

// prettier-ignore
async function closeProfile(profile: Profile, app = profile.app, gracefulTimeoutMs = closeTimeouts.graceful) {
  if (!app || profile.app !== app) return; const child = profile.child; if (!child) throw new Error("Teacher app process is unavailable before close"); if (child.exitCode !== null || child.signalCode !== null) { forcedCloseProfiles.add(profile); profile.app = null; profile.child = null; return; }
  let timer: NodeJS.Timeout | undefined;
  let closeTimedOut = false;
  try { await Promise.race([app.close(), new Promise<void>((resolve) => { timer = setTimeout(() => { closeTimedOut = true; resolve(); }, gracefulTimeoutMs); })]); } catch { closeTimedOut = true; }
  finally { if (timer) clearTimeout(timer); }
  if (child.exitCode === null && !closeTimedOut) await Promise.race([new Promise<void>((resolve) => child.once("exit", () => resolve())), new Promise<void>((resolve) => setTimeout(resolve, 1_000))]);
  if (child.exitCode === null && processExists(child.pid)) { forcedCloseProfiles.add(profile); child.kill(); console.info(`TEACHER_HOST_CLOSE_EMERGENCY pid=${child.pid ?? 0}`); await Promise.race([new Promise<void>((resolve) => child.once("exit", () => resolve())), new Promise<void>((resolve) => setTimeout(resolve, closeTimeouts.emergency))]); }
  if (child.exitCode === null && processExists(child.pid)) throw new Error(`TEACHER_HOST_CLOSE_FAILED pid=${child.pid ?? 0}`); profile.app = null; profile.child = null;
}

// prettier-ignore
async function openProfile(profile: Profile, readinessTimeoutMs = startupTimeouts.initial, retryCleanExit = true): Promise<HostHandle> {
  if (profile.app) throw new Error("Teacher app profile is already open");
  let app: ElectronApplication; const lifecyclePath = join(profile.path, `lifecycle-${randomUUID()}.log`);
  // prettier-ignore
  try { app = await electron.launch({ executablePath: applicationPath, args: [`--boxcraft-test-config=${profile.configPath}`], env: { ...process.env, BOXCRAFT_E2E_MODE: "1", BOXCRAFT_TEST_LIFECYCLE_LOG: lifecyclePath }, timeout: startupTimeouts.launch }); }
  catch (error) { const diagnostics: StartupDiagnostics = { failure: null, lifecycle: [] }; await readLifecycle(lifecyclePath, diagnostics); const startup = error instanceof Error ? /TEACHER_HOST_STARTUP_FAILED stage=(configuration|host|window) code=([A-Za-z0-9_-]{1,96})/.exec(error.message)?.[0] : null; throw new Error(`${startup ?? diagnostics.failure ?? "TEACHER_HOST_STARTUP_FAILED stage=launch code=TEACHER_HOST_START_FAILED"} lifecycle=${diagnostics.lifecycle.slice(-4).join(",") || "none"}`); }
  profile.app = app; const child = app.process(); profile.child = child;
  const diagnostics = observeStartup(app);
  // prettier-ignore
  let stage = "teacher-listener"; const teacherOrigin = `http://127.0.0.1:${profile.teacherPort}`;
  try {
    // prettier-ignore
    await waitForListener(`${teacherOrigin}/teacher/`, child, diagnostics, stage, readinessTimeoutMs, lifecyclePath);
    // prettier-ignore
    stage = "student-listener"; const nonce = randomBytes(24).toString("base64url");
    const proof = await fetch(`http://127.0.0.1:${profile.studentPort}/api/classroom/proof`, {
      method: "POST",
      signal: AbortSignal.timeout(readinessTimeoutMs),
      headers: {
        "Content-Type": "application/json",
        Origin: "https://scftsnow.github.io",
      },
      body: JSON.stringify({ nonce }),
    });
    if (!proof.ok)
      throw new Error(`Student listener returned HTTP ${proof.status}`);
    // prettier-ignore
    stage = "profile-proof"; const signed = parseProofEnvelope(await proof.json());
    const identity = await loadTeacherIdentity(join(profile.path, "identity"));
    if (
      signed.proof.nonce !== nonce ||
      signed.proof.origin !== profile.candidateOrigin ||
      signed.proof.installationId !== identity.installationId
    )
      throw new Error(
        "Student listener proof did not match its installed profile",
      );
    profile.instanceId = identity.installationId;
    profile.app = app;
    return {
      teacherUrl: `${teacherOrigin}/teacher/`,
      profilePath: profile.path,
      instanceId: profile.instanceId,
      pid: child.pid ?? 0,
      readState: () => ({
        state:
          profile.app === app && child.exitCode === null && child.signalCode === null
            ? "ready"
            : "stopped",
      }),
      async close() {
        if (profile.app !== app) return;
        await closeProfile(profile, app);
      },
      // prettier-ignore
      reopen: async () => { if (forcedCloseProfiles.has(profile)) throw new Error("TEACHER_HOST_REOPEN_REQUIRES_GRACEFUL_CLOSE"); await availablePorts(2, [profile.teacherPort, profile.studentPort]); return openProfile(profile, startupTimeouts.restart); },
    };
  } catch (error) {
    // prettier-ignore
    const status = error instanceof Error ? /^Student listener returned HTTP ([0-9]{3})$/.exec(error.message)?.[1] : undefined, safeFailure = startupFailure(diagnostics, stage, child.exitCode), retryableMarker = diagnostics.failure === null || /code=SINGLE_INSTANCE_LOCK_BUSY$/.test(diagnostics.failure), cleanExit = stage === "teacher-listener" && !status && child.exitCode === 0 && retryableMarker; await closeProfile(profile, app, closeTimeouts.startupFailure); let portsReady = false; if (retryCleanExit && cleanExit && child.pid && !processExists(child.pid)) { try { await availablePorts(2, [profile.teacherPort, profile.studentPort]); portsReady = true; } catch {} } if (portsReady) { forcedCloseProfiles.delete(profile); return openProfile(profile, readinessTimeoutMs, false); } throw new Error(status ? `${safeFailure} httpStatus=${status}` : safeFailure);
  }
}

// prettier-ignore
const closeProofBrowser = async (browser: Awaited<ReturnType<typeof chromium.launch>> | null, context: BrowserContext | null, page: Page | null) => { await page?.close(); await context?.close(); await browser?.close(); };

// prettier-ignore
async function routeStudentHosts(page: Page, profiles: Profile[]) {
  await page.route("**/*", async (route) => {
    const requested = new URL(route.request().url());
    if (requested.origin === "https://scftsnow.github.io" && requested.pathname.startsWith("/cuboid-review-lab/")) {
      const path = requested.pathname.replace(/^\/cuboid-review-lab(?=\/|$)/, "");
      return route.fulfill({ response: await route.fetch({ url: new URL(`${path}${requested.search}`, previewOrigin).href, timeout: startupTimeouts.initial }) });
    }
    const profile = profiles.find((item) => requested.origin === item.candidateOrigin);
    if (!profile) return route.continue();
    const local = new URL(requested.pathname + requested.search, `http://127.0.0.1:${profile.studentPort}`);
    const response = await route.fetch({ url: local.href, headers: { ...route.request().headers(), origin: "https://scftsnow.github.io" }, timeout: startupTimeouts.initial });
    await route.fulfill({ response });
  });
}

// prettier-ignore
async function verifyOfficialStudentRoutes(page: Page, profiles: Profile[]) {
  for (const profile of profiles) {
    const candidate = profile.candidateOrigin;
    const nonce = randomBytes(24).toString("base64url");
    const result = await page.evaluate(async ({ url, value, timeout }) => { const response = await fetch(`${url}/api/classroom/proof`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ nonce: value }), signal: AbortSignal.timeout(timeout) }); return { ok: response.ok, status: response.status, body: await response.json() }; }, { url: candidate, value: nonce, timeout: startupTimeouts.initial });
    if (!result.ok)
      throw new Error(`Official Pages route returned HTTP ${result.status}`);
    const signed = parseProofEnvelope(result.body);
    if (signed.proof.nonce !== nonce || signed.proof.origin !== candidate || signed.proof.installationId !== profile.instanceId) throw new Error("Official Pages route did not reach the matching student listener");
  }
}

// prettier-ignore
export async function startTeacherHostFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "boxcraft-teacher-host-"));
  const profiles: Profile[] = [];
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;
  try {
    const [portA, portB, studentA, studentB] = await availablePorts(4);
    for (const [index, label, teacherPort, studentPort] of [
      [0, "a", portA, studentA],
      [1, "b", portB, studentB],
    ] as const) {
      const profilePath = join(root, label);
      await mkdir(profilePath, { recursive: true });
      const configPath = join(profilePath, "launch.json");
      const candidateOrigin = `https://boxcraft-${randomUUID()}.invalid`;
      await writeFile(
        configPath,
        JSON.stringify({
          userDataDir: profilePath,
          resourcesPath: join(dirname(applicationPath), "resources"),
          teacherPort,
          studentPort,
          studentPageUrl: STUDENT_PAGE_URL,
          candidateOrigin,
        }),
      );
      profiles.push({
        path: profilePath,
        configPath,
        teacherPort,
        studentPort,
        candidateOrigin,
        instanceId: `${index}`,
        app: null,
        child: null,
      });
    }
    const launches = await Promise.allSettled(profiles.map((profile) => openProfile(profile))); const failedLaunch = launches.find((result) => result.status === "rejected"); if (failedLaunch?.status === "rejected") throw failedLaunch.reason; const [a, b] = launches.map((result) => (result as PromiseFulfilledResult<HostHandle>).value);
    // prettier-ignore
    console.info("installed teacher hosts", a.pid, b.pid, a.profilePath, b.profilePath, a.instanceId, b.instanceId);
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      serviceWorkers: "block",
      bypassCSP: true,
    });
    page = await context.newPage();
    await routeStudentHosts(page, profiles);
    await page.goto(STUDENT_PAGE_URL, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    if (new URL(page.url()).origin !== "https://scftsnow.github.io")
      throw new Error(
        "Student browser page did not retain the official Pages origin",
      );
    await verifyOfficialStudentRoutes(page, profiles);
    await closeProofBrowser(browser, context, page);
    browser = null;
    context = null;
    page = null;
    return {
      a,
      b,
      async close() {
        await Promise.all(profiles.map((profile) => closeProfile(profile)));
        await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
      },
    };
  } catch (error) {
    await closeProofBrowser(browser, context, page);
    await Promise.all(profiles.map((profile) => closeProfile(profile)));
    await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    throw error;
  }
}
