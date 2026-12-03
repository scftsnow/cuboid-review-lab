import { app, dialog, net, shell, type BrowserWindow } from "electron";
import {
  downloadTeacherUpdate,
  findTeacherUpdate,
} from "./teacherUpdateFeed.js";

export async function offerTeacherUpdate(window: BrowserWindow) {
  if (!app.isPackaged || process.platform !== "win32" || process.arch !== "x64")
    return;
  let update;
  try {
    update = await findTeacherUpdate(app.getVersion(), net.fetch);
  } catch {
    console.warn("TEACHER_UPDATE_CHECK_FAILED");
    return;
  }
  if (!update || window.isDestroyed()) return;
  const answer = await dialog.showMessageBox(window, {
    type: "question",
    title: "박스크래프트 업데이트",
    message: "교사 앱 " + update.version + " 버전이 나왔어요.",
    detail: "지금 업데이트하면 교사 앱이 닫히고 설치가 시작됩니다.",
    buttons: ["나중에", "업데이트"],
    defaultId: 0,
    cancelId: 0,
  });
  if (answer.response !== 1 || window.isDestroyed()) return;
  let installer: Awaited<ReturnType<typeof downloadTeacherUpdate>> | undefined;
  window.setProgressBar(2);
  try {
    installer = await downloadTeacherUpdate(update);
    if (window.isDestroyed()) {
      await installer.discard();
      return;
    }
    const error = await shell.openPath(installer.path);
    if (error) throw new Error("TEACHER_UPDATE_INSTALLER_OPEN_FAILED");
    app.quit();
  } catch {
    await installer?.discard().catch(() => {});
    if (!window.isDestroyed())
      await dialog.showMessageBox(window, {
        type: "error",
        title: "박스크래프트 업데이트",
        message: "업데이트 설치 파일을 준비하지 못했어요.",
        detail:
          "교사 앱을 계속 사용할 수 있어요. 다시 실행하면 새 버전을 확인합니다.",
      });
  } finally {
    if (!window.isDestroyed()) window.setProgressBar(-1);
  }
}
