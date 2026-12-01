import { builtinModules } from "node:module";
import { resolve } from "node:path";

const nodeBuiltins = builtinModules.flatMap((name) => [name, `node:${name}`]);

export default {
  build: {
    outDir: "work/teacher-host-build/main",
    emptyOutDir: true,
    target: "node24",
    lib: {
      entry: resolve("src/teacherHost/desktopMain.ts"),
      formats: ["es"],
      fileName: () => "desktopMain.mjs",
    },
    rollupOptions: {
      external: ["electron", ...nodeBuiltins],
    },
  },
};
