import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";

const MIME_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".glb": "model/gltf-binary",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".ogg": "audio/ogg",
  ".otf": "font/otf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const STATIC_PREFIXES = [
  "/teacher/",
  "/assets/",
  "/village-assets/",
  "/fonts/",
];

function decodePath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (
    !decoded.startsWith("/") ||
    decoded.includes("\\") ||
    decoded.includes("\0")
  ) {
    return null;
  }
  if (
    decoded.split("/").some((segment) => segment === ".." || segment === ".")
  ) {
    return null;
  }
  if (/^[A-Za-z]:/.test(decoded.slice(1))) {
    return null;
  }
  return decoded;
}

function relativeAssetPath(requestPath: string): string | null {
  if (requestPath === "/teacher/") {
    return "teacher/index.html";
  }
  if (!STATIC_PREFIXES.some((prefix) => requestPath.startsWith(prefix))) {
    return null;
  }
  if (requestPath.endsWith("/")) {
    return null;
  }
  return requestPath.slice(1);
}

function sendNotFound(response: ServerResponse): void {
  response.statusCode = 404;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end("Not found");
}

function errorCode(error: unknown): string {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return "";
  }
  return String(error.code);
}

function resolveAsset(staticRoot: string, requestPath: string): string | null {
  const relativePath = relativeAssetPath(requestPath);
  if (relativePath === null) {
    return null;
  }
  const extension = extname(relativePath).toLowerCase();
  if (!Object.hasOwn(MIME_TYPES, extension)) {
    return null;
  }
  const root = resolve(staticRoot);
  const candidate = resolve(root, relativePath);
  if (!candidate.startsWith(`${root}${sep}`)) {
    return null;
  }
  return candidate;
}

function isWithinRoot(root: string, candidate: string): boolean {
  return candidate.startsWith(`${root}${sep}`);
}

export function createTeacherAssetHandler(staticRoot: string) {
  return async function handleTeacherAsset(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<boolean> {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return false;
    }

    let pathname: string;
    try {
      const requestTarget = request.url ?? "/";
      if (requestTarget.startsWith("/")) {
        const queryIndex = requestTarget.indexOf("?");
        pathname =
          queryIndex === -1
            ? requestTarget
            : requestTarget.slice(0, queryIndex);
      } else {
        pathname = new URL(requestTarget, "http://127.0.0.1").pathname;
      }
    } catch {
      return false;
    }

    const decodedPath = decodePath(pathname);
    if (decodedPath === null) {
      return false;
    }

    const requestedAsset = resolveAsset(staticRoot, decodedPath);
    if (requestedAsset === null) {
      return false;
    }

    let assetPath: string;
    let info;
    try {
      const root = await realpath(staticRoot);
      assetPath = await realpath(requestedAsset);
      if (!isWithinRoot(root, assetPath)) {
        return false;
      }
      info = await stat(assetPath);
    } catch (error) {
      if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR") {
        sendNotFound(response);
        return true;
      }
      return false;
    }
    if (!info.isFile()) {
      sendNotFound(response);
      return true;
    }

    const extension = extname(assetPath).toLowerCase();
    response.statusCode = 200;
    response.setHeader("Content-Type", MIME_TYPES[extension]);
    response.setHeader("Content-Length", info.size);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Cache-Control",
      extension === ".html" ? "no-cache" : "public, max-age=3600",
    );
    if (request.method === "HEAD") {
      response.end();
      return true;
    }

    try {
      await pipeline(createReadStream(assetPath), response);
    } catch {
      if (response.headersSent) {
        response.destroy();
      } else {
        response.statusCode = 500;
        response.setHeader("Content-Type", "text/plain; charset=utf-8");
        response.end("Asset read failed");
      }
    }
    return true;
  };
}
