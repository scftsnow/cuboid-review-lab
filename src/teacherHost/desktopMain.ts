import { app, BrowserWindow, dialog } from "electron";
import { startTeacherHost } from "./classroomHost.js";
import {
  readTeacherHostConfig,
  TeacherHostConfigError,
} from "./teacherHostConfig.js";

type StartupStage = "configuration" | "host" | "window";

const STAGE_LABELS: Record<StartupStage, string> = {
  configuration: "설정 확인",
  host: "교사 호스트 시작",
  window: "교사 창 열기",
};

const ownsInstance = app.requestSingleInstanceLock();
let teacherWindow: BrowserWindow | null = null;
let host: Awaited<ReturnType<typeof startTeacherHost>> | null = null;
let closingHost = false;
let hostClosed = false;

function errorCode(error: unknown, stage: StartupStage) {
  if (stage === "configuration" && error instanceof TeacherHostConfigError) {
    return error.code;
  }
  if (error instanceof Error && error.message.startsWith("TUNNEL_NOT_READY")) {
    return "TUNNEL_NOT_READY";
  }
  return "TEACHER_HOST_START_FAILED";
}

function showStartupFailure(stage: StartupStage, code: string) {
  dialog.showErrorBox(
    "박스크래프트 교사 호스트",
    `${STAGE_LABELS[stage]} 단계에서 시작하지 못했습니다. 오류 코드: ${code}`,
  );
}

function focusTeacherWindow() {
  if (!teacherWindow || teacherWindow.isDestroyed()) return;
  if (teacherWindow.isMinimized()) teacherWindow.restore();
  teacherWindow.focus();
}

async function openTeacherWindow() {
  let stage: StartupStage = "configuration";
  try {
    const config = readTeacherHostConfig({
      userDataDir: app.getPath("userData"),
      resourcesPath: process.resourcesPath,
    });
    stage = "host";
    host = await startTeacherHost(config);

    stage = "window";
    teacherWindow = new BrowserWindow({
      width: 1280,
      height: 850,
      minWidth: 900,
      minHeight: 640,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });

    const allowedOrigin = new URL(host.teacherUrl).origin;
    teacherWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    teacherWindow.webContents.on("will-navigate", (event, url) => {
      if (new URL(url).origin !== allowedOrigin) event.preventDefault();
    });
    teacherWindow.once("ready-to-show", () => teacherWindow?.show());
    teacherWindow.on("closed", () => {
      teacherWindow = null;
    });
    await teacherWindow.loadURL(host.teacherUrl);
  } catch (error) {
    showStartupFailure(stage, errorCode(error, stage));
    throw error;
  }
}

async function closeOwnedHost() {
  if (!host || closingHost || hostClosed) return;
  closingHost = true;
  try {
    await host.close();
  } catch {
    console.error("TEACHER_HOST_CLOSE_FAILED");
  } finally {
    hostClosed = true;
    host = null;
    closingHost = false;
  }
}

if (!ownsInstance) {
  app.quit();
} else {
  app.on("second-instance", focusTeacherWindow);

  app.whenReady().then(async () => {
    try {
      await openTeacherWindow();
    } catch {
      app.quit();
    }
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (!host || hostClosed) return;
    event.preventDefault();
    if (closingHost) return;
    void closeOwnedHost().finally(() => app.quit());
  });
}
