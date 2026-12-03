import type { BrowserWindow } from "electron";
import { beforeEach, expect, it, vi } from "vitest";
import { offerTeacherUpdate } from "../../src/teacherHost/teacherAutoUpdate";

const mocks = vi.hoisted(() => ({
  quit: vi.fn(),
  prompt: vi.fn(),
  open: vi.fn(),
  find: vi.fn(),
  download: vi.fn(),
  discard: vi.fn(),
}));

vi.mock("electron", () => ({
  app: { isPackaged: true, getVersion: () => "0.1.1", quit: mocks.quit },
  dialog: { showMessageBox: mocks.prompt },
  net: { fetch },
  shell: { openPath: mocks.open },
}));

vi.mock("../../src/teacherHost/teacherUpdateFeed", () => ({
  findTeacherUpdate: mocks.find,
  downloadTeacherUpdate: mocks.download,
}));

const window = {
  isDestroyed: () => false,
  setProgressBar: vi.fn(),
} as unknown as BrowserWindow;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.find.mockResolvedValue({ version: "0.1.2" });
  mocks.download.mockResolvedValue({
    path: "fixture.exe",
    discard: mocks.discard,
  });
  mocks.open.mockResolvedValue("");
});

const windowsTest = it.skipIf(
  process.platform !== "win32" || process.arch !== "x64",
);

windowsTest(
  "does not download or launch after the teacher chooses later",
  async () => {
    mocks.prompt.mockResolvedValue({ response: 0 });
    await offerTeacherUpdate(window);
    expect(mocks.prompt).toHaveBeenCalledOnce();
    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.quit).not.toHaveBeenCalled();
  },
);

windowsTest(
  "opens only the verified installer after positive consent",
  async () => {
    mocks.prompt.mockResolvedValue({ response: 1 });
    await offerTeacherUpdate(window);
    expect(mocks.download).toHaveBeenCalledOnce();
    expect(mocks.open).toHaveBeenCalledExactlyOnceWith("fixture.exe");
    expect(mocks.quit).toHaveBeenCalledOnce();
  },
);
