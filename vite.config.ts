import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import { classroomPlugin } from "./src/classroom/server/classroomPlugin";

export default defineConfig({
  base: "./",
  plugins: [classroomPlugin()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve("index.html"),
        village: resolve("village.html"),
        teacher: resolve("teacher/index.html"),
        student: resolve("student/index.html"),
      },
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    exclude: ["tests/e2e/**/*.spec.ts", "node_modules/**", "dist/**"],
    environment: "node",
    clearMocks: true,
    restoreMocks: true,
  },
});
