// prettier-ignore
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { attachClassroomPresenceSocket } from "../classroom/server/classroomPresenceSocket.js";
import { createClassroomDirectory } from "../classroom/server/classroomDirectory.js";
import { createClassroomRoutes } from "../classroom/server/classroomRoutes.js";
import { createStudentInviteRedirect } from "../classroom/server/studentInviteRedirect.js";
import { createClassroomShare } from "../classroom/server/classroomShare.js";
import { openClassroomStore } from "../classroom/server/classroomStore.js";
// prettier-ignore
import { readTeacherHostConfig, TEACHER_LOOPBACK_HOST, type TeacherHostConfig, type TeacherHostInput } from "./teacherHostConfig.js";
import { createTeacherAssetHandler } from "./serveClassroomAssets.js";
import { loadTeacherIdentity } from "./teacherIdentity.js";
import {
  createStudentTunnel,
  type StudentTunnelOptions,
} from "./teacherStudentTunnel.js";
import { createRelayReachability } from "./relayReachability.js";
type HostStartupStage =
  | "identity"
  | "teacher-listener"
  | "student-listener"
  | "teacher-presence"
  | "student-presence";
// prettier-ignore
function startupError(error: unknown, stage: HostStartupStage, code: "TUNNEL_NOT_READY" | "TEACHER_HOST_START_FAILED") {
  const value = typeof error === "object" && error !== null && "code" in error ? (error as { code?: unknown }).code : null;
  const diagnosticCode = typeof value === "string" && /^(?:E[A-Z0-9_]+|ERR_[A-Z0-9_]+|SQLITE_[A-Z0-9_]+|TUNNEL_NOT_READY)$/.test(value) ? value : "UNKNOWN";
  return Object.assign(new Error(`${code}: ${stage} (${diagnosticCode})`), { name: "TeacherHostStartError", code, stage, diagnosticCode });
}
function listen(
  server: Server,
  port: number,
  allowPortFallback = false,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const attempt = (candidate: number, canFallback: boolean) => {
      const onError = (error: Error & { code?: string }) => {
        server.off("error", onError);
        if (canFallback && error.code === "EADDRINUSE") {
          attempt(0, false);
          return;
        }
        reject(error);
      };
      server.once("error", onError);
      server.listen(candidate, TEACHER_LOOPBACK_HOST, () => {
        server.off("error", onError);
        const address = server.address();
        if (!address || typeof address === "string") {
          reject(
            new Error("TEACHER_HOST_START_FAILED: invalid listener address"),
          );
          return;
        }
        resolve(address.port);
      });
    };
    attempt(port, allowPortFallback);
  });
}
// prettier-ignore
async function closeServer(server: Server | null) { if (server?.listening) await new Promise<void>((resolve) => server.close(() => resolve())); }
const localOrigin = (port: number) => `http://${TEACHER_LOOPBACK_HOST}:${port}`;
function handler(
  routes: ReturnType<typeof createClassroomRoutes>,
  beforeRoute?: (
    request: IncomingMessage,
    response: ServerResponse,
  ) => boolean | Promise<boolean>,
) {
  return (request: IncomingMessage, response: ServerResponse) => {
    void (async () => {
      if (beforeRoute && (await beforeRoute(request, response))) return;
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

export async function startTeacherHost(
  input: TeacherHostConfig | TeacherHostInput,
  options: StudentTunnelOptions = {},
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
  let tunnel: ReturnType<typeof createStudentTunnel> | undefined;
  let relay: ReturnType<typeof createRelayReachability> | undefined;
  let closing: Promise<void> | null = null;
  let startupStage: HostStartupStage = "identity";
  const identity = await loadTeacherIdentity(config.identityDir).catch(
    (error) => {
      directory.close();
      throw startupError(error, startupStage, "TEACHER_HOST_START_FAILED");
    },
  );
  const share = createClassroomShare({
    directory,
    identity,
    studentPageUrl: config.studentPageUrl,
  });
  const close = async () => {
    if (closing) return closing;
    closing = (async () => {
      share.setRun(null);
      let failure: unknown;
      // prettier-ignore
      for (const stop of [() => relay?.close(), () => tunnel?.close(), () => studentSocket?.close(), () => teacherSocket?.close(), () => closeServer(studentServer), () => closeServer(teacherServer), () => directory.close()]) try { await stop(); } catch (error) { failure ??= error; }
      if (failure) throw failure;
    })();
    return closing;
  };

  try {
    const teacherRoutes = createClassroomRoutes({
      directory,
      share: {
        ...share,
        async issue(token, waitForReady = true, retry = false) {
          if (!directory.readActiveRoomForTeacher(token))
            return { state: "unavailable", code: "CLASSROOM_FORBIDDEN" };
          let snapshot = tunnel?.readState();
          if (waitForReady) {
            if (relay?.state() !== "ready") await tunnel?.prepare();
            snapshot = tunnel?.readState();
          } else if (snapshot?.state === "starting") {
            void tunnel?.prepare();
            // prettier-ignore
            return { state: "starting", ...(snapshot.progress ? { progress: snapshot.progress } : {}) };
          }
          if (snapshot?.state === "error" && relay) {
            if (
              relay.state() === "idle" ||
              (relay.state() === "error" && retry)
            )
              relay.start();
            if (relay.state() === "starting")
              return { state: "starting", relay: true };
            if (relay.state() === "ready") {
              const invite = await share.issue(token);
              return invite.state === "ready"
                ? { ...invite, relay: true }
                : invite;
            }
          } else if (snapshot?.state === "error" && retry) {
            void tunnel?.prepare();
            return { state: "starting" };
          }
          if (snapshot?.state === "error")
            return {
              state: "unavailable",
              code: "TUNNEL_NOT_READY",
              ...(snapshot.failure ? { reason: snapshot.failure } : {}),
            };
          return share.issue(token);
        },
      },
      mode: "teacher",
    });
    teacherServer = createServer(
      handler(teacherRoutes, createTeacherAssetHandler(config.staticRoot)),
    );
    startupStage = "teacher-listener";
    const teacherPort = await listen(teacherServer, config.teacherPort, true);
    const studentRoutes = createClassroomRoutes({
      directory,
      share,
      mode: "public",
      allowedOrigin: config.studentPageOrigin,
    });
    studentServer = createServer(
      handler(
        studentRoutes,
        createStudentInviteRedirect(share.resolveStudentInvite),
      ),
    );
    startupStage = "student-listener";
    const studentPort = await listen(studentServer, config.studentPort);
    const teacherOrigin = localOrigin(teacherPort);
    const teacherUrl = `${teacherOrigin}/teacher/`;
    const studentLoopbackOrigin = localOrigin(studentPort);
    relay = config.relayBase
      ? createRelayReachability({
          relayBase: config.relayBase,
          localOrigin: studentLoopbackOrigin,
          share,
        })
      : undefined;
    startupStage = "teacher-presence";
    teacherSocket = attachClassroomPresenceSocket(teacherServer, {
      directory,
      allowedOrigin: teacherOrigin,
      role: "teacher",
    });
    startupStage = "student-presence";
    studentSocket = attachClassroomPresenceSocket(studentServer, {
      directory,
      allowedOrigin: config.studentPageOrigin,
      role: "student",
    });
    tunnel = createStudentTunnel(
      config,
      studentLoopbackOrigin,
      identity,
      share,
      options,
    );
    const studentTunnel = tunnel;
    void studentTunnel.prepare();
    return {
      teacherUrl,
      get studentOrigin() {
        return studentTunnel.readState().origin;
      },
      readState: studentTunnel.readState,
      close,
    };
  } catch (error) {
    const failure = startupError(
      error,
      startupStage,
      "TEACHER_HOST_START_FAILED",
    );
    await close();
    throw failure;
  }
}
