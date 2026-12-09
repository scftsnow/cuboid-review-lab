import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";

const DEFAULT_START_TIMEOUT_MS = 20_000;
const MAX_OUTPUT_BUFFER = 8_192;
const QUICK_TUNNEL_HOST = /^[a-z0-9-]+\.trycloudflare\.com$/i;
const REGISTERED = /Registered tunnel connection/i;

export interface QuickTunnelRun {
  candidateOrigin: string;
  registered?: () => boolean;
  closed: Promise<void>;
  close(): Promise<void>;
}

export interface StartQuickTunnelOptions {
  executable: string;
  studentOrigin: string;
  signal?: AbortSignal;
  startTimeoutMs?: number;
  protocol?: "auto" | "quic" | "http2";
  edgeIpVersion?: 4 | 6;
}

function assertLoopbackStudentOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("TUNNEL_NOT_READY: invalid student origin");
  }

  const host = url.hostname.toLowerCase();
  const loopback =
    host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (
    url.protocol !== "http:" ||
    !loopback ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "TUNNEL_NOT_READY: student origin must be a loopback HTTP origin",
    );
  }
  return url.origin;
}

function candidateFromOutput(output: string): string | null {
  const matches = output.match(/https:\/\/[^\s"'<>]+/gi) ?? [];
  for (const match of matches) {
    const candidate = match.replace(/[),.;\]]+$/, "");
    try {
      const url = new URL(candidate);
      if (
        url.protocol === "https:" &&
        QUICK_TUNNEL_HOST.test(url.hostname) &&
        url.pathname === "/" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash
      ) {
        return url.origin;
      }
    } catch {
      // Ignore unrelated or incomplete child output.
    }
  }
  return null;
}

/** Starts one child-owned Quick Tunnel and returns its unproven candidate URL. */
export function startQuickTunnel({
  executable,
  studentOrigin,
  signal,
  startTimeoutMs = DEFAULT_START_TIMEOUT_MS,
  protocol,
  edgeIpVersion,
}: StartQuickTunnelOptions): Promise<QuickTunnelRun> {
  const target = assertLoopbackStudentOrigin(studentOrigin);
  if (!executable.trim())
    throw new Error("TUNNEL_NOT_READY: missing executable");
  if (!Number.isFinite(startTimeoutMs) || startTimeoutMs <= 0) {
    throw new Error("TUNNEL_NOT_READY: invalid start timeout");
  }
  if (signal?.aborted) throw new Error("TUNNEL_NOT_READY: start aborted");

  return new Promise((resolve, reject) => {
    let child: ChildProcessByStdio<null, Readable, Readable>;
    try {
      child = spawn(
        executable,
        [
          "tunnel",
          "--url",
          target,
          "--no-autoupdate",
          ...(protocol ? ["--protocol", protocol] : []),
          ...(edgeIpVersion
            ? ["--edge-ip-version", String(edgeIpVersion)]
            : []),
        ],
        {
          shell: false,
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        },
      );
    } catch {
      reject(new Error("TUNNEL_NOT_READY: could not start child"));
      return;
    }

    let settled = false;
    let closed = false;
    let registered = false;
    let output = "";
    let resolveClosed!: () => void;
    const closedPromise = new Promise<void>((done) => {
      resolveClosed = done;
    });

    const removeAbortListener = () =>
      signal?.removeEventListener("abort", onAbort);
    const stopChild = () => {
      if (!closed && !child.killed) child.kill();
    };
    const rejectStart = (message: string) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      removeAbortListener();
      stopChild();
      reject(new Error(`TUNNEL_NOT_READY: ${message}`));
    };
    const onAbort = () => {
      if (!settled) rejectStart("start aborted");
      else stopChild();
    };
    const timer = setTimeout(
      () => rejectStart("startup timed out"),
      startTimeoutMs,
    );
    const inspectOutput = (chunk: Buffer | string) => {
      output = (output + chunk.toString()).slice(-MAX_OUTPUT_BUFFER);
      if (REGISTERED.test(output)) registered = true;
      const candidateOrigin = candidateFromOutput(output);
      if (!candidateOrigin || settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({
        candidateOrigin,
        registered: () => registered,
        closed: closedPromise,
        close: async () => {
          stopChild();
          await closedPromise;
        },
      });
    };

    child.stdout.on("data", inspectOutput);
    child.stderr.on("data", inspectOutput);
    child.once("error", () => rejectStart("child process error"));
    child.once("close", () => {
      closed = true;
      if (timer) clearTimeout(timer);
      removeAbortListener();
      resolveClosed();
      if (!settled) rejectStart("child exited before publishing a candidate");
    });

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
