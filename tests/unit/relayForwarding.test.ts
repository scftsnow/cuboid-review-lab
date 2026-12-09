import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { startRelayServer } from "../../src/relay/relayServer";
import { connectRelay } from "../../src/teacherHost/relayConnector";
import { createRelayReachability } from "../../src/teacherHost/relayReachability";

const STUDENT_ORIGIN = "https://scftsnow.github.io";
const ROOM = "relay-room-1";
let closers: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of closers.reverse()) await close();
  closers = [];
});

async function startOrigin() {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      response.setHeader("access-control-allow-origin", STUDENT_ORIGIN);
      response.end(
        JSON.stringify({
          path: request.url,
          method: request.method,
          origin: request.headers.origin,
          body,
        }),
      );
    });
  });
  const sockets = new WebSocketServer({
    server,
    path: "/api/classroom/presence",
  });
  sockets.on("connection", (socket) => {
    socket.on("message", (data) => socket.send(`echo:${data.toString()}`));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${address.port}`,
    async close() {
      for (const client of sockets.clients) client.terminate();
      await new Promise<void>((resolve) => sockets.close(() => resolve()));
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

it("forwards HTTP requests and presence sockets through a relay room", async () => {
  const origin = await startOrigin();
  const relay = await startRelayServer();
  const connector = connectRelay({
    relayBase: relay.origin,
    roomId: ROOM,
    secret: "test-secret",
    localOrigin: origin.origin,
  });
  closers.push(
    () => origin.close(),
    () => relay.close(),
    () => connector.close(),
  );
  const base = `${relay.origin}/t/${ROOM}`;
  const post = () =>
    fetch(`${base}/api/classroom/find`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: STUDENT_ORIGIN,
      },
      body: JSON.stringify({ className: "테스트 학급" }),
    });
  await expect.poll(async () => (await post()).status).toBe(200);
  const response = await post();
  expect(await response.json()).toEqual({
    path: "/api/classroom/find",
    method: "POST",
    origin: STUDENT_ORIGIN,
    body: JSON.stringify({ className: "테스트 학급" }),
  });

  const socket = new WebSocket(
    `${relay.origin.replace("http", "ws")}/t/${ROOM}/api/classroom/presence`,
    { headers: { origin: STUDENT_ORIGIN } },
  );
  await new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  const echoed = new Promise<string>((resolve) =>
    socket.once("message", (data) => resolve(data.toString())),
  );
  socket.send("hello");
  expect(await echoed).toBe("echo:hello");
  socket.close();
});

it("starts the relay fallback and publishes its run", async () => {
  const origin = await startOrigin();
  const relay = await startRelayServer();
  let run: {
    runId: string;
    origin: string;
    state: "candidate" | "ready";
  } | null = null;
  const reachability = createRelayReachability({
    relayBase: relay.origin,
    localOrigin: origin.origin,
    share: {
      setRun: (next) => {
        run = next;
      },
    },
  });
  closers.push(
    () => origin.close(),
    () => relay.close(),
    () => reachability.close(),
  );
  reachability.start();
  await expect.poll(() => reachability.state()).toBe("ready");
  expect(run).not.toBeNull();
  expect(run!.origin).toBe(`${relay.origin}/t/${run!.runId}`);
  const response = await fetch(`${run!.origin}/api/classroom/find`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: STUDENT_ORIGIN,
    },
    body: "{}",
  });
  expect(response.status).toBe(200);
});

const deployedRelay = process.env.BOXCRAFT_RELAY_URL;

it.skipIf(!deployedRelay)("forwards through the deployed relay", async () => {
  const origin = await startOrigin();
  const relayBase = deployedRelay!;
  const room = `deploy-${Date.now().toString(36)}`;
  const connector = connectRelay({
    relayBase,
    roomId: room,
    secret: "deploy-secret",
    localOrigin: origin.origin,
  });
  closers.push(
    () => origin.close(),
    () => connector.close(),
  );
  await connector.ready;
  const response = await fetch(`${relayBase}/t/${room}/api/classroom/find`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: STUDENT_ORIGIN,
    },
    body: "{}",
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    path: "/api/classroom/find",
  });
});
