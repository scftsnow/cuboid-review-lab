import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  build: {
    rolldownOptions: {
      input: {
        main: resolve("index.html"),
        village: resolve("village.html"),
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
