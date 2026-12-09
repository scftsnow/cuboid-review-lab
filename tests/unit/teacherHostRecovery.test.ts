import QRCode from "qrcode";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { startTeacherHost } from "../../src/teacherHost/classroomHost";
import {
  parseInviteEnvelope,
  parseInviteQrUrl,
} from "../../src/classroom/classroomInviteContract";
import {
  STUDENT_PAGE_ORIGIN,
  STUDENT_PAGE_URL,
} from "../../src/teacherHost/teacherHostConfig";

let root: string;
let closeHost: (() => Promise<void>) | undefined;

afterEach(async () => {
  vi.restoreAllMocks();
  await closeHost?.();
  closeHost = undefined;
  if (root) await rm(root, { recursive: true, force: true });
});

it("opens the teacher page when proof fails and issues a QR only after a later valid proof", async () => {
  root = await mkdtemp(join(tmpdir(), "boxcraft-host-test-"));
  await mkdir(join(root, "teacher"));
  await writeFile(join(root, "teacher/index.html"), "teacher");
  const qr = vi.spyOn(QRCode, "toDataURL");
  let origin = "";
  let recovered = false;
  let failedProofs = 0;
  let gatewayFailures = 0;
  const attempts: { protocol?: string; edge?: number }[] = [];
  let releaseProof!: () => void;
  const pendingProof = new Promise<void>((resolve) => {
    releaseProof = resolve;
  });
  const { teacherUrl, close } = await startTeacherHost(
    {
      dbPath: join(root, "classrooms.sqlite"),
      identityDir: join(root, "identity"),
      staticRoot: root,
      cloudflaredPath: "fixture",
      teacherPort: 0,
      studentPort: 0,
      studentPageUrl: STUDENT_PAGE_URL,
      studentPageOrigin: STUDENT_PAGE_ORIGIN,
    },
    {
      async startTunnel({ studentOrigin, protocol, edgeIpVersion }) {
        attempts.push({ protocol, edge: edgeIpVersion });
        origin = studentOrigin;
        return {
          candidateOrigin: "https://test-class.trycloudflare.com",
          closed: new Promise<void>(() => {}),
          close: async () => {},
        };
      },
      async fetch(input, init) {
        if (!recovered) {
          failedProofs += 1;
          await pendingProof;
          return new Response("intercepted proof");
        }
        if (gatewayFailures++ === 0) return new Response(null, { status: 502 });
        const proof = await fetch(
          new URL(new URL(String(input)).pathname, origin),
          init,
        );
        return new Response(await proof.arrayBuffer(), {
          status: proof.status,
          headers: proof.headers,
        });
      },
    },
  );
  closeHost = close;
  expect(await (await fetch(teacherUrl)).text()).toBe("teacher");
  const post = async (action: string, data: object) =>
    (
      await fetch(new URL("/api/classroom/" + action, teacherUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();
  const session = (await post("create", {
    className: "교실",
    name: "교사",
    avatarId: "hero",
  })) as { token: string };
  try {
    expect(
      await post("share", { token: session.token, waitForReady: false }),
    ).toMatchObject({ state: "starting" });
    expect(qr).not.toHaveBeenCalled();
  } finally {
    releaseProof();
  }
  const original = await post("share", { token: session.token });
  expect(original).toEqual({
    state: "unavailable",
    code: "TUNNEL_NOT_READY",
    reason: "unreachable",
  });
  expect(failedProofs).toBeGreaterThan(0);
  expect(attempts[0]).toEqual({ protocol: undefined, edge: undefined });
  expect(attempts).toContainEqual({ protocol: "http2", edge: undefined });
  expect(attempts).toContainEqual({ protocol: "http2", edge: 4 });
  recovered = true;
  const share = await post("share", { token: session.token });
  expect(share).toMatchObject({
    state: "ready",
    qrDataUrl: expect.stringMatching(/^data:image/),
  });
  expect(gatewayFailures).toBeGreaterThan(1);
  const short = new URL(String(qr.mock.lastCall?.[0]));
  expect(short.href.length).toBeLessThan(90);
  expect(short.pathname).toMatch(/^\/i\/[A-Za-z0-9_-]{32}$/);
  const redirect = await fetch(new URL(short.pathname, origin), {
    redirect: "manual",
  });
  expect(redirect.status).toBe(302);
  expect(redirect.headers.get("location")).toBe(share.studentUrl);
  const invalid = await fetch(new URL("/i/" + "A".repeat(32), origin), {
    redirect: "manual",
  });
  expect(invalid.status).toBe(410);
});

const deployedRelay = process.env.BOXCRAFT_RELAY_URL;

it.skipIf(!deployedRelay)(
  "issues invites through the deployed relay when the tunnel cannot start",
  async () => {
    root = await mkdtemp(join(tmpdir(), "boxcraft-host-relay-"));
    await mkdir(join(root, "teacher"));
    await writeFile(join(root, "teacher/index.html"), "teacher");
    const { teacherUrl, close } = await startTeacherHost({
      dbPath: join(root, "classrooms.sqlite"),
      identityDir: join(root, "identity"),
      staticRoot: root,
      cloudflaredPath: "missing-fixture",
      teacherPort: 0,
      studentPort: 0,
      studentPageUrl: STUDENT_PAGE_URL,
      studentPageOrigin: STUDENT_PAGE_ORIGIN,
      relayBase: deployedRelay,
    });
    closeHost = close;
    const post = async (action: string, data: object) =>
      (
        await fetch(new URL("/api/classroom/" + action, teacherUrl), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        })
      ).json();
    const session = (await post("create", {
      className: "릴레이 교실",
      name: "교사",
      avatarId: "hero",
    })) as { token: string };
    let share: { state: string; studentUrl?: string } = { state: "" };
    await expect
      .poll(
        async () => {
          share = await post("share", { token: session.token });
          return share.state;
        },
        { timeout: 15_000, interval: 500 },
      )
      .toBe("ready");
    const { envelope } = parseInviteQrUrl(share.studentUrl!);
    const invite = parseInviteEnvelope({
      payload: envelope.payload,
      signature: envelope.signature,
    }).invite;
    expect(invite.origin.startsWith(deployedRelay!)).toBe(true);
    const found = await fetch(`${invite.origin}/api/classroom/find`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: STUDENT_PAGE_ORIGIN,
      },
      body: JSON.stringify({ inviteCode: invite.inviteCode }),
    });
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({ className: "릴레이 교실" });
  },
  30_000,
);
