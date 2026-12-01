import { randomBytes, createPublicKey, verify } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { parseProofEnvelope } from "../classroom/classroomInviteContract.js";
import { attachClassroomPresenceSocket } from "../classroom/server/classroomPresenceSocket.js";
import { createClassroomDirectory } from "../classroom/server/classroomDirectory.js";
import { createClassroomRoutes } from "../classroom/server/classroomRoutes.js";
import { createClassroomShare } from "../classroom/server/classroomShare.js";
import { openClassroomStore } from "../classroom/server/classroomStore.js";
import {
  readTeacherHostConfig,
  TEACHER_LOOPBACK_HOST,
  type TeacherHostConfig,
  type TeacherHostInput,
} from "./teacherHostConfig.js";
import { createTeacherAssetHandler } from "./serveClassroomAssets.js";
import { loadTeacherIdentity } from "./teacherIdentity.js";
import {
  startQuickTunnel,
  type QuickTunnelRun,
  type StartQuickTunnelOptions,
} from "./tunnelProcess.js";

// prettier-ignore
type TeacherHostState = { state: "starting" | "ready" | "error" | "stopped"; runId: string | null; origin: string | null; errorCode?: "TUNNEL_NOT_READY" | "TEACHER_HOST_START_FAILED" };
// prettier-ignore
type StartOptions = { startTunnel?: (options: StartQuickTunnelOptions) => Promise<QuickTunnelRun>; fetch?: typeof globalThis.fetch };

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once("error", onError);
    server.listen(port, TEACHER_LOOPBACK_HOST, () => {
      server.off("error", onError);
      const address = server.address();
      if (!address || typeof address === "string")
        return reject(
          new Error("TEACHER_HOST_START_FAILED: invalid listener address"),
        );
      resolve(address.port);
    });
  });
}

async function closeServer(server: Server | null) {
  if (server?.listening)
    await new Promise<void>((resolve) => server.close(() => resolve()));
}

const localOrigin = (port: number) => `http://${TEACHER_LOOPBACK_HOST}:${port}`;

function handler(
  routes: ReturnType<typeof createClassroomRoutes>,
  assets?: ReturnType<typeof createTeacherAssetHandler>,
) {
  return (request: IncomingMessage, response: ServerResponse) => {
    void (async () => {
      if (assets && (await assets(request, response))) return;
      routes(request, response, () => {
        response.writeHead(404, { "Cache-Control": "no-store" });
        response.end();
      });
    })().catch(() => {
      if (response.headersSent) response.destroy();
      else {
        response.writeHead(500, { "Cache-Control": "no-store" });
        response.end();
      }
    });
  };
}

async function proveCandidate(
  origin: string,
  allowedOrigin: string,
  runId: string,
  identity: Awaited<ReturnType<typeof loadTeacherIdentity>>,
  fetcher: typeof globalThis.fetch,
) {
  const nonce = randomBytes(32).toString("base64url");
  const proofUrl = new URL("/api/classroom/proof", origin).href;
  const response = await fetcher(proofUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: allowedOrigin },
    body: JSON.stringify({ nonce }),
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  if (
    !response.ok ||
    response.redirected ||
    (response.url && response.url !== proofUrl)
  )
    throw new Error("TUNNEL_NOT_READY: candidate probe failed");
  const signed = parseProofEnvelope(await response.json());
  const key = createPublicKey({
    key: { ...identity.publicKey, ext: true },
    format: "jwk",
  });
  const valid = verify(
    "sha256",
    signed.payloadBytes,
    { key, dsaEncoding: "ieee-p1363" },
    signed.signatureBytes,
  );
  if (
    !valid ||
    signed.proof.origin !== origin ||
    signed.proof.installationId !== identity.installationId ||
    signed.proof.runId !== runId ||
    signed.proof.nonce !== nonce
  )
    throw new Error("TUNNEL_NOT_READY: candidate signature did not match");
}

export async function startTeacherHost(
  input: TeacherHostConfig | TeacherHostInput,
  options: StartOptions = {},
) {
  const config: TeacherHostConfig =
    "dbPath" in input ? input : readTeacherHostConfig(input);
  const store = openClassroomStore(config.dbPath);
  const directory = createClassroomDirectory(store);
  let teacherServer: Server | null = null;
  let studentServer: Server | null = null;
  let teacherSocket: ReturnType<typeof attachClassroomPresenceSocket> | null =
    null;
  let studentSocket: ReturnType<typeof attachClassroomPresenceSocket> | null =
    null;
  let tunnel: QuickTunnelRun | null = null;
  let closing: Promise<void> | null = null;
  let closed = false;
  let state: TeacherHostState = {
    state: "starting",
    runId: null,
    origin: null,
  };
  const identity = await loadTeacherIdentity(config.identityDir).catch(
    (error) => {
      directory.close();
      throw error;
    },
  );
  const share = createClassroomShare({
    directory,
    identity,
    studentPageUrl: config.studentPageUrl,
  });
  const close = async () => {
    if (closing) return closing;
    closed = true;
    closing = (async () => {
      share.setRun(null);
      let failure: unknown;
      // prettier-ignore
      for (const stop of [() => tunnel?.close(), () => studentSocket?.close(), () => teacherSocket?.close(), () => closeServer(studentServer), () => closeServer(teacherServer), () => directory.close()]) try { await stop(); } catch (error) { failure ??= error; }
      if (failure) throw failure;
      state = { state: "stopped", runId: null, origin: null };
    })();
    return closing;
  };

  try {
    const teacherRoutes = createClassroomRoutes({
      directory,
      share,
      mode: "teacher",
    });
    teacherServer = createServer(
      handler(teacherRoutes, createTeacherAssetHandler(config.staticRoot)),
    );
    const teacherPort = await listen(teacherServer, config.teacherPort);
    const studentRoutes = createClassroomRoutes({
      directory,
      share,
      mode: "public",
      allowedOrigin: config.studentPageOrigin,
    });
    studentServer = createServer(handler(studentRoutes));
    const studentPort = await listen(studentServer, config.studentPort);
    const teacherOrigin = localOrigin(teacherPort);
    const teacherUrl = `${teacherOrigin}/teacher/`;
    const studentLoopbackOrigin = localOrigin(studentPort);
    teacherSocket = attachClassroomPresenceSocket(teacherServer, {
      directory,
      allowedOrigin: teacherOrigin,
      role: "teacher",
    });
    studentSocket = attachClassroomPresenceSocket(studentServer, {
      directory,
      allowedOrigin: config.studentPageOrigin,
      role: "student",
    });
    tunnel = await (options.startTunnel ?? startQuickTunnel)({
      executable: config.cloudflaredPath,
      studentOrigin: studentLoopbackOrigin,
    });
    const runId = randomBytes(18).toString("base64url");
    state = { state: "starting", runId, origin: tunnel.candidateOrigin };
    share.setRun({ runId, origin: tunnel.candidateOrigin, state: "candidate" });
    await proveCandidate(
      tunnel.candidateOrigin,
      config.studentPageOrigin,
      runId,
      identity,
      options.fetch ?? fetch,
    );
    if (closed)
      throw new Error("TEACHER_HOST_START_FAILED: host closed during startup");
    share.setRun({ runId, origin: tunnel.candidateOrigin, state: "ready" });
    state = { state: "ready", runId, origin: tunnel.candidateOrigin };
    void tunnel.closed.then(() => {
      if (closed || state.runId !== runId) return;
      share.setRun(null);
      void close().finally(() => {
        state = {
          state: "error",
          runId,
          origin: tunnel?.candidateOrigin ?? null,
          errorCode: "TUNNEL_NOT_READY",
        };
      });
    });
    return {
      teacherUrl,
      studentOrigin: tunnel.candidateOrigin,
      readState: () => ({ ...state }),
      close,
    };
  } catch (error) {
    const errorCode =
      error instanceof Error && error.message.startsWith("TUNNEL_NOT_READY")
        ? "TUNNEL_NOT_READY"
        : "TEACHER_HOST_START_FAILED";
    // prettier-ignore
    state = { state: "error", runId: state.runId, origin: state.origin, errorCode };
    await close();
    throw error;
  }
}
