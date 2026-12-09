export { RelayRoom } from "./relayRoomObject.js";

type Env = { ROOMS: DurableObjectNamespace };

const ROUTE = /^\/(?:connect|t)\/([A-Za-z0-9_-]{8,64})(?:\/|$)/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const match = ROUTE.exec(new URL(request.url).pathname);
    if (!match) return new Response(null, { status: 404 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(match[1]));
    return stub.fetch(request);
  },
};
