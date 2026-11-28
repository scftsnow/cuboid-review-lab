import { resolve } from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { defineConfig } from "vitest/config";
import { classroomPlugin } from "./src/classroom/server/classroomPlugin";

const e2eMode = "boxcraft-e2e";
const fixturePath = "/tests/e2e/fixtures/cuboidStandalone.html";

const rootRedirectHtml =
  "<!doctype html>\n" +
  '<html lang="ko">\n' +
  "  <head>\n" +
  '    <meta charset="UTF-8" />\n' +
  '    <meta http-equiv="refresh" content="0; url=student/" />\n' +
  "    <title>박스크래프트 · 학급 입장</title>\n" +
  "  </head>\n" +
  "  <body>\n" +
  '    <a href="student/">박스크래프트 입장</a>\n' +
  "  </body>\n" +
  "</html>\n";

function splitUrl(url: string | undefined) {
  const current = url ?? "/";
  const separator = current.indexOf("?");
  if (separator === -1) return { path: current, query: "" };
  return { path: current.slice(0, separator), query: current.slice(separator) };
}

function isRootHtml(path: string) {
  return path.replace(/^\//, "") === "index.html";
}

function rootEntryPlugin(isE2E: boolean): Plugin {
  function install(middlewares: ViteDevServer["middlewares"]) {
    middlewares.use((request, response, next) => {
      const { path, query } = splitUrl(request.url);
      if (!isE2E && path === fixturePath) {
        response.statusCode = 404;
        response.end("Not found");
        return;
      }
      if (path === "/" || path === "/index.html") {
        request.url = isE2E ? fixturePath + query : "/student/" + query;
      }
      next();
    });
  }

  return {
    name: "boxcraft-root-entry",
    configureServer(server) {
      install(server.middlewares);
    },
    configurePreviewServer(server) {
      install(server.middlewares);
    },
    transformIndexHtml(html, context) {
      if (isE2E || !isRootHtml(context.path)) return html;
      return rootRedirectHtml;
    },
  };
}

export default defineConfig(({ mode }) => {
  const isE2E = mode === e2eMode;
  const entries = {
    village: resolve("village.html"),
    teacher: resolve("teacher/index.html"),
    student: resolve("student/index.html"),
  };

  return {
    base: "./",
    plugins: [rootEntryPlugin(isE2E), classroomPlugin()],
    build: {
      ...(isE2E ? { outDir: "dist-e2e" } : {}),
      rolldownOptions: {
        input: {
          ...(isE2E
            ? { index: resolve(fixturePath.replace(/^\//, "")) }
            : { main: resolve("index.html") }),
          ...entries,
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
  };
});
