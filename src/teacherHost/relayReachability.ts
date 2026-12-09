import { randomBytes } from "node:crypto";
import { joinClassroomUrl } from "../classroom/classroomInviteContract.js";
import type { createClassroomShare } from "../classroom/server/classroomShare.js";
import { connectRelay, type RelayConnector } from "./relayConnector.js";

export type RelayReachabilityOptions = {
  relayBase: string;
  localOrigin: string;
  share: Pick<ReturnType<typeof createClassroomShare>, "setRun">;
};

export type RelayReachabilityState = "idle" | "starting" | "ready" | "error";

export function createRelayReachability({
  relayBase,
  localOrigin,
  share,
}: RelayReachabilityOptions) {
  let connector: RelayConnector | undefined;
  let state: RelayReachabilityState = "idle";

  function start() {
    if (connector || state === "starting" || state === "ready") return;
    const runId = randomBytes(18).toString("base64url");
    const origin = joinClassroomUrl(relayBase, `t/${runId}`);
    const secret = randomBytes(24).toString("base64url");
    state = "starting";
    const current = connectRelay({
      relayBase,
      roomId: runId,
      secret,
      localOrigin,
    });
    connector = current;
    void current.ready.then(
      () => {
        if (connector !== current) return;
        state = "ready";
        share.setRun({ runId, origin, state: "ready" });
      },
      () => {
        if (connector !== current) return;
        connector = undefined;
        state = "error";
        current.close();
      },
    );
    void current.closed.then(() => {
      if (connector !== current) return;
      connector = undefined;
      state = "error";
      share.setRun(null);
    });
  }

  return {
    start,
    state: () => state,
    close() {
      const current = connector;
      connector = undefined;
      state = "idle";
      current?.close();
    },
  };
}
