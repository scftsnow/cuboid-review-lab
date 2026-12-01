import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  readTeacherHostConfig,
  STUDENT_PAGE_URL,
} from "../../src/teacherHost/teacherHostConfig.js";
import { startTeacherHost } from "../../src/teacherHost/classroomHost.js";
import { loadTeacherIdentity } from "../../src/teacherHost/teacherIdentity.js";
import type { QuickTunnelRun } from "../../src/teacherHost/tunnelProcess.js";

type HostHandle = {
  teacherUrl: string;
  studentOrigin: string;
  profilePath: string;
  instanceId: string;
  readState(): ReturnType<NonNullable<Profile["host"]>["readState"]>;
  close(): Promise<void>;
  reopen(): Promise<HostHandle>;
};

type Fixture = {
  a: HostHandle;
  b: HostHandle;
  studentPageUrl: string;
  close(): Promise<void>;
};

type Profile = {
  path: string;
  config: ReturnType<typeof readTeacherHostConfig>;
  instanceId: string;
  host: Awaited<ReturnType<typeof startTeacherHost>> | null;
};

async function availablePorts(count: number): Promise<number[]> {
  const servers = Array.from({ length: count }, () => createServer());
  try {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise<void>((resolveListen, reject) => {
            server.once("error", reject);
            server.listen(0, "127.0.0.1", () => resolveListen());
          }),
      ),
    );
    return servers.map((server) => {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Could not reserve a teacher host port");
      return address.port;
    });
  } finally {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise<void>((done) => {
            if (server.listening) server.close(() => done());
            else done();
          }),
      ),
    );
  }
}

function syntheticTransport() {
  const candidateOrigin = `https://boxcraft-${randomUUID()}.trycloudflare.com`;
  let finish!: () => void;
  const closed = new Promise<void>((resolveClosed) => {
    finish = resolveClosed;
  });
  let isClosed = false;
  return {
    candidateOrigin,
    closed,
    async close() {
      if (isClosed) return;
      isClosed = true;
      finish();
    },
  } satisfies QuickTunnelRun;
}

function localProofFetch(studentOrigin: string): typeof fetch {
  return async (input, init) => {
    const requested = new URL(
      input instanceof Request ? input.url : String(input),
    );
    const local = new URL(
      `${requested.pathname}${requested.search}`,
      studentOrigin,
    );
    const headers = new Headers(init?.headers);
    headers.set("Origin", "https://scftsnow.github.io");
    const response = await globalThis.fetch(local, { ...init, headers });
    return new Response(await response.arrayBuffer(), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

async function openProfile(profile: Profile): Promise<HostHandle> {
  if (profile.host) throw new Error("Teacher host profile is already open");
  let localStudentOrigin = "";
  const startTunnel = async ({ studentOrigin }: { studentOrigin: string }) => {
    localStudentOrigin = studentOrigin;
    return syntheticTransport();
  };
  const host = await startTeacherHost(profile.config, {
    startTunnel,
    fetch: async (input, init) => {
      return localProofFetch(localStudentOrigin)(input, init);
    },
  });
  profile.host = host;
  return {
    teacherUrl: host.teacherUrl,
    studentOrigin: host.studentOrigin,
    profilePath: profile.path,
    instanceId: profile.instanceId,
    readState: host.readState,
    async close() {
      if (profile.host !== host) return;
      profile.host = null;
      await host.close();
    },
    reopen: () => openProfile(profile),
  };
}

export async function startTeacherHostFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "boxcraft-teacher-host-"));
  const profiles: Profile[] = [];
  let closed = false;
  try {
    const ports = await availablePorts(2);
    for (const [index, label] of ["a", "b"].entries()) {
      const profilePath = join(root, label);
      const config = readTeacherHostConfig({
        userDataDir: profilePath,
        resourcesPath: root,
        overrides: {
          teacherPort: ports[index],
          studentPort: 0,
          staticRoot: resolve(process.cwd(), "dist"),
          cloudflaredPath: join(root, "synthetic-cloudflared.exe"),
        },
      });
      const identity = await loadTeacherIdentity(config.identityDir);
      profiles.push({
        path: profilePath,
        config,
        instanceId: identity.installationId,
        host: null,
      });
    }
    const [a, b] = await Promise.all(profiles.map(openProfile));
    return {
      a,
      b,
      studentPageUrl: STUDENT_PAGE_URL,
      async close() {
        if (closed) return;
        closed = true;
        try {
          await Promise.all(profiles.map((profile) => profile.host?.close()));
        } finally {
          await rm(root, { recursive: true, force: true });
        }
      },
    };
  } catch (error) {
    try {
      await Promise.all(profiles.map((profile) => profile.host?.close()));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
    throw error;
  }
}
