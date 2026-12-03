import { createPublicKey, randomBytes, verify } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { parseProofEnvelope } from "../classroom/classroomInviteContract.js";
import type { createClassroomShare } from "../classroom/server/classroomShare.js";
import type { TeacherHostConfig } from "./teacherHostConfig.js";
import type { loadTeacherIdentity } from "./teacherIdentity.js";
import { startQuickTunnel, type QuickTunnelRun } from "./tunnelProcess.js";

type ProofFetch = (url: string, init?: RequestInit) => Promise<Response>;

export type StudentTunnelOptions = {
  startTunnel?: typeof startQuickTunnel;
  fetch?: ProofFetch;
};
type Identity = Awaited<ReturnType<typeof loadTeacherIdentity>>;
type Share = ReturnType<typeof createClassroomShare>;
type State = {
  state: "starting" | "ready" | "error" | "stopped";
  runId: string | null;
  origin: string | null;
  errorCode?: "TUNNEL_NOT_READY";
};

const retryableStatuses = new Set([
  502, 503, 504, 520, 521, 522, 523, 524, 530,
]);

function retryableNetworkError(error: unknown) {
  const value = error as { cause?: { code?: string }; message?: string };
  return (
    /^(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|UND_ERR_(?:CONNECT_TIMEOUT|SOCKET))$/.test(
      value?.cause?.code ?? "",
    ) ||
    /ERR_(?:NAME_NOT_RESOLVED|CONNECTION_(?:REFUSED|RESET|TIMED_OUT)|TIMED_OUT)$/.test(
      value?.message ?? "",
    )
  );
}

async function proveCandidate(
  origin: string,
  allowedOrigin: string,
  runId: string,
  identity: Identity,
  fetcher: ProofFetch,
  closing: AbortSignal,
) {
  const proofUrl = new URL("/api/classroom/proof", origin).href;
  const nonce = randomBytes(32).toString("base64url");
  const signal = AbortSignal.any([closing, AbortSignal.timeout(45_000)]);
  const key = createPublicKey({
    key: { ...identity.publicKey, ext: true },
    format: "jwk",
  });
  for (;;) {
    let response: Response | undefined;
    try {
      response = await fetcher(proofUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: allowedOrigin },
        body: JSON.stringify({ nonce }),
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      });
    } catch (error) {
      if (
        signal.aborted ||
        (!retryableNetworkError(error) &&
          !(error instanceof Error && error.name === "TimeoutError"))
      )
        throw error;
    }
    if (response && !retryableStatuses.has(response.status)) {
      if (
        !response.ok ||
        response.redirected ||
        (response.url && response.url !== proofUrl)
      )
        throw new Error("Unexpected student tunnel response");
      const signed = parseProofEnvelope(await response.json());
      if (
        !verify(
          "sha256",
          signed.payloadBytes,
          { key, dsaEncoding: "ieee-p1363" },
          signed.signatureBytes,
        ) ||
        signed.proof.origin !== origin ||
        signed.proof.installationId !== identity.installationId ||
        signed.proof.runId !== runId ||
        signed.proof.nonce !== nonce
      )
        throw new Error("Student tunnel proof does not match this run");
      return;
    }
    await response?.body?.cancel().catch(() => {});
    await delay(500, undefined, { signal });
  }
}

export function createStudentTunnel(
  config: TeacherHostConfig,
  studentOrigin: string,
  identity: Identity,
  share: Pick<Share, "setRun">,
  options: StudentTunnelOptions,
) {
  const lifetime = new AbortController();
  let active: QuickTunnelRun | undefined;
  let pending: Promise<void> | undefined;
  let state: State = { state: "starting", runId: null, origin: null };

  function unavailable() {
    share.setRun(null);
    state = {
      state: "error",
      runId: null,
      origin: null,
      errorCode: "TUNNEL_NOT_READY",
    };
  }

  async function start() {
    state = { state: "starting", runId: null, origin: null };
    const began = performance.now();
    let candidateAt: number | null = null;
    try {
      const tunnel = await (options.startTunnel ?? startQuickTunnel)({
        executable: config.cloudflaredPath,
        studentOrigin,
        signal: lifetime.signal,
      });
      active = tunnel;
      candidateAt = performance.now();
      lifetime.signal.throwIfAborted();
      const runId = randomBytes(18).toString("base64url");
      const origin = tunnel.candidateOrigin;
      state = { state: "starting", runId, origin };
      share.setRun({ runId, origin, state: "candidate" });
      await proveCandidate(
        origin,
        config.studentPageOrigin,
        runId,
        identity,
        options.fetch ?? fetch,
        lifetime.signal,
      );
      lifetime.signal.throwIfAborted();
      share.setRun({ runId, origin, state: "ready" });
      state = { state: "ready", runId, origin };
      console.info("TEACHER_HOST_STUDENT_TUNNEL_READY", {
        candidateMs: Math.round(candidateAt - began),
        proofMs: Math.round(performance.now() - candidateAt),
      });
      void tunnel.closed.then(() => {
        if (active !== tunnel || lifetime.signal.aborted) return;
        active = undefined;
        unavailable();
      });
    } catch {
      const tunnel = active;
      active = undefined;
      await tunnel?.close().catch(() => {});
      if (!lifetime.signal.aborted) {
        console.warn("TEACHER_HOST_STUDENT_TUNNEL_UNAVAILABLE", {
          stage: candidateAt === null ? "candidate" : "proof",
          elapsedMs: Math.round(performance.now() - began),
        });
        unavailable();
      }
    }
  }

  function prepare(): Promise<void> {
    if (lifetime.signal.aborted || state.state === "ready")
      return Promise.resolve();
    pending ??= start().finally(() => {
      pending = undefined;
    });
    return pending;
  }

  return {
    prepare,
    readState: () => ({ ...state }),
    async close() {
      lifetime.abort();
      share.setRun(null);
      const tunnel = active;
      active = undefined;
      await tunnel?.close();
      await pending;
      state = { state: "stopped", runId: null, origin: null };
    },
  };
}
