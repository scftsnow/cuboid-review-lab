import { builtinModules } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL(".", import.meta.url)));
const nodeBuiltins = builtinModules.flatMap((name) => [name, `node:${name}`]);

export default {
  root: projectRoot,
  build: {
    outDir: resolve(projectRoot, "work/teacher-host-build/main"),
    emptyOutDir: true,
    target: "node24",
    lib: {
      entry: resolve(projectRoot, "src/teacherHost/desktopMain.ts"),
      formats: ["es"],
      fileName: () => "desktopMain.mjs",
    },
    rollupOptions: {
      external: ["electron", "ws", "qrcode", ...nodeBuiltins],
    },
  },
};
