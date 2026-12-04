import { app, BrowserWindow, dialog, Menu, net } from "electron";
import { appendFileSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { startTeacherHost } from "./classroomHost.js";
import { offerTeacherUpdate } from "./teacherAutoUpdate.js";
// prettier-ignore
import { readTeacherHostConfig, STUDENT_PAGE_URL } from "./teacherHostConfig.js";
const titled = (title: string) => `${title || "교사"} v${app.getVersion()}`;
type StartupStage = "configuration" | "host" | "window";
const STAGE_LABELS: Record<StartupStage, string> = {
  configuration: "설정 확인",
  host: "교사 호스트 시작",
  window: "교사 창 열기",
};
type TestLaunchConfig = {
  userDataDir: string;
  resourcesPath: string;
  teacherPort: number;
  studentPort: number;
  studentPageUrl: string;
  candidateOrigin: string;
};
type TestTransport = {
  candidateOrigin: string;
  closed: Promise<void>;
  close(): Promise<void>;
};
function readTestLaunchConfig(): TestLaunchConfig | null {
  const argument = process.argv.find((value) =>
    value.startsWith("--boxcraft-test-config="),
  );
  if (process.env.BOXCRAFT_E2E_MODE !== "1" || !argument) return null;
  const path = argument.slice("--boxcraft-test-config=".length);
  if (!isAbsolute(path)) throw new Error("Invalid test launch path");
  const value = JSON.parse(
    readFileSync(path, "utf8"),
  ) as Partial<TestLaunchConfig>;
  if (
    typeof value.userDataDir !== "string" ||
    !isAbsolute(value.userDataDir) ||
    typeof value.resourcesPath !== "string" ||
    !isAbsolute(value.resourcesPath) ||
    !Number.isInteger(value.teacherPort) ||
    Number(value.teacherPort) < 1 ||
    Number(value.teacherPort) > 65535 ||
    !Number.isInteger(value.studentPort) ||
    Number(value.studentPort) < 1 ||
    Number(value.studentPort) > 65535 ||
    value.teacherPort === value.studentPort ||
    value.studentPageUrl !== STUDENT_PAGE_URL ||
    typeof value.candidateOrigin !== "string"
  ) {
    throw new Error("Invalid test launch configuration");
  }
  const candidate = new URL(value.candidateOrigin);
  if (
    candidate.protocol !== "https:" ||
    !candidate.hostname.endsWith(".invalid") ||
    candidate.origin !== value.candidateOrigin
  ) {
    throw new Error("Invalid test candidate origin");
  }
  return value as TestLaunchConfig;
}
function createTestTransport(candidateOrigin: string): TestTransport {
  let finish!: () => void;
  const closed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let isClosed = false;
  return {
    candidateOrigin,
    closed,
    async close() {
      if (isClosed) return;
      isClosed = true;
      finish();
    },
  };
}
function createLocalProofFetch(studentOrigin: string): typeof fetch {
  return async (input, init) => {
    const requested = new URL(
      input instanceof Request ? input.url : String(input),
    );
    const local = new URL(requested.pathname + requested.search, studentOrigin);
    const headers = new Headers(init?.headers);
    headers.set("Origin", "https://scftsnow.github.io");
    const response = await globalThis.fetch(local, { ...init, headers });
    return new Response(await response.arrayBuffer(), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
let testLaunch: TestLaunchConfig | null = null,
  invalidTestLaunch = false;
try {
  testLaunch = readTestLaunchConfig();
  if (testLaunch) app.setPath("userData", testLaunch.userDataDir);
} catch {
  invalidTestLaunch = true;
}
const ownsInstance = app.requestSingleInstanceLock();
let teacherWindow: BrowserWindow | null = null;
let host: Awaited<ReturnType<typeof startTeacherHost>> | null = null;
let closingHost = false;
// prettier-ignore
const writeTestLog = (line: string) => { const path = process.env.BOXCRAFT_TEST_LIFECYCLE_LOG; if (!testLaunch || !path || !isAbsolute(path) || resolve(path) !== path || dirname(path) !== resolve(testLaunch.userDataDir) || !/^lifecycle-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.log$/i.test(basename(path)) || !(/^(TEACHER_HOST_STARTUP_FAILED stage=(configuration|host|window) code=[A-Z0-9_]{1,64}|TH_LIFECYCLE [a-z-]{1,48} [0-9]+(?:\.[0-9])?)$/.test(line))) return; try { appendFileSync(path, `${line}\n`, { encoding: "utf8", flag: "a" }); } catch {} };
// prettier-ignore
const logTestLifecycle = (phase: string, elapsedMs: number) => { if (!testLaunch || !/^[a-z-]{1,48}$/.test(phase) || !Number.isFinite(elapsedMs) || elapsedMs < 0) return; const line = `TH_LIFECYCLE ${phase} ${elapsedMs.toFixed(1)}`; console.error(line); writeTestLog(line); };
function errorCode(error: unknown, stage: StartupStage) {
  const issue = error as NodeJS.ErrnoException;
  if (stage === "configuration" && issue.code) return String(issue.code);
  const diagnostic = error as { diagnosticCode?: string; stage?: string };
  if (diagnostic.diagnosticCode) {
    // prettier-ignore
    return `${String(diagnostic.stage ?? "UNKNOWN").toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_${String(diagnostic.diagnosticCode).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`.slice(0, 64);
  }
  const nested = issue.cause as NodeJS.ErrnoException | undefined;
  const cause = String(
    issue.code ?? nested?.code ?? issue.name ?? "",
  ).toUpperCase();
  return /^[A-Z0-9_]{1,64}$/.test(cause) ? cause : "TEACHER_HOST_START_FAILED";
}
function showStartupFailure(stage: StartupStage, code: string) {
  const line = `TEACHER_HOST_STARTUP_FAILED stage=${stage} code=${code}`;
  console.error(line);
  writeTestLog(line);
  const message = `${STAGE_LABELS[stage]} 단계에서 시작하지 못했습니다. 오류 코드: ${code}`;
  if (process.env.BOXCRAFT_E2E_MODE !== "1")
    dialog.showErrorBox("박스크래프트 교사 호스트", message);
}
function focusTeacherWindow() {
  if (!teacherWindow || teacherWindow.isDestroyed()) return;
  if (teacherWindow.isMinimized()) teacherWindow.restore();
  teacherWindow.focus();
}
async function openTeacherWindow() {
  let stage: StartupStage = "configuration";
  try {
    const config = testLaunch
      ? readTeacherHostConfig({
          userDataDir: testLaunch.userDataDir,
          resourcesPath: testLaunch.resourcesPath,
          overrides: {
            teacherPort: testLaunch.teacherPort,
            studentPort: testLaunch.studentPort,
            studentPageUrl: testLaunch.studentPageUrl,
          },
        })
      : readTeacherHostConfig({
          userDataDir: app.getPath("userData"),
          resourcesPath: process.resourcesPath,
        });
    stage = "host";
    if (testLaunch) {
      let studentOrigin = "";
      host = await startTeacherHost(config, {
        startTunnel: async ({ studentOrigin: localOrigin }) => {
          studentOrigin = localOrigin;
          return createTestTransport(testLaunch!.candidateOrigin);
        },
        fetch: async (input, init) =>
          createLocalProofFetch(studentOrigin)(input, init),
      });
    } else {
      host = await startTeacherHost(config, { fetch: net.fetch });
    }
    stage = "window";
    teacherWindow = new BrowserWindow({
      width: 1280,
      height: 850,
      minWidth: 900,
      minHeight: 640,
      show: !testLaunch,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    teacherWindow.setTitle(titled("박스크래프트 교사"));
    const allowedOrigin = new URL(host.teacherUrl).origin;
    teacherWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    // prettier-ignore
    teacherWindow.webContents.on("page-title-updated", (event, title) => { event.preventDefault(); teacherWindow?.setTitle(titled(title)); });
    teacherWindow.webContents.on("will-navigate", (event, url) => {
      if (new URL(url).origin !== allowedOrigin) event.preventDefault();
    });
    if (!testLaunch)
      teacherWindow.once("ready-to-show", () => teacherWindow?.show());
    // prettier-ignore
    teacherWindow.on("closed", () => { teacherWindow = null; });
    await teacherWindow.loadURL(host.teacherUrl);
    // prettier-ignore
    if (!testLaunch) void offerTeacherUpdate(teacherWindow).catch(() => console.warn("TEACHER_UPDATE_FAILED"));
  } catch (error) {
    showStartupFailure(stage, errorCode(error, stage));
    throw error;
  }
}
async function closeOwnedHost() {
  if (!host || closingHost) return;
  closingHost = true;
  const closeStartedAt = performance.now();
  logTestLifecycle("host-close-start-ms", 0);
  try {
    await host.close();
    // prettier-ignore
    logTestLifecycle("host-close-complete-ms", performance.now() - closeStartedAt);
  } catch {
    console.error("TEACHER_HOST_CLOSE_FAILED");
  } finally {
    host = null;
    closingHost = false;
  }
}
if (!ownsInstance) {
  if (testLaunch) {
    showStartupFailure("configuration", "SINGLE_INSTANCE_LOCK_BUSY");
  }
  app.quit();
} else {
  app.on("second-instance", focusTeacherWindow);
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    if (invalidTestLaunch) {
      showStartupFailure("configuration", "TEACHER_HOST_INVALID_INPUT");
      app.quit();
      return;
    }
    try {
      await openTeacherWindow();
    } catch {
      app.quit();
    }
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    logTestLifecycle("before-quit-ms", process.uptime() * 1000);
    if (!host) return;
    event.preventDefault();
    if (closingHost) return;
    void closeOwnedHost().finally(() => app.quit());
  });
  // prettier-ignore
  app.on("will-quit", () => logTestLifecycle("will-quit-ms", process.uptime() * 1000));
}
