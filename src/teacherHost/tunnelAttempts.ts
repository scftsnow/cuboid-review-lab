export type TunnelAttempt = { protocol?: "http2"; edgeIpVersion?: 4 };

export type TunnelProgress = {
  attempt: number;
  total: number;
  protocol: "quic" | "http2";
  ipv4: boolean;
};

export type TunnelFailure = "start" | "unreachable" | "closed";

export const TUNNEL_ATTEMPTS: readonly TunnelAttempt[] = [
  {},
  { protocol: "http2" },
  { protocol: "http2", edgeIpVersion: 4 },
  { edgeIpVersion: 4 },
  { protocol: "http2", edgeIpVersion: 4 },
];

export function orderedAttempts(
  start: number,
): { attempt: TunnelAttempt; index: number }[] {
  const offset =
    Number.isInteger(start) && start > 0 && start < TUNNEL_ATTEMPTS.length
      ? start
      : 0;
  return TUNNEL_ATTEMPTS.map((_, position) => {
    const index = (offset + position) % TUNNEL_ATTEMPTS.length;
    return { attempt: TUNNEL_ATTEMPTS[index], index };
  });
}

export function progressOf(
  attempt: TunnelAttempt,
  position: number,
): TunnelProgress {
  return {
    attempt: position + 1,
    total: TUNNEL_ATTEMPTS.length,
    protocol: attempt.protocol ?? "quic",
    ipv4: attempt.edgeIpVersion === 4,
  };
}
