import { describe, expect, it } from "vitest";
import {
  orderedAttempts,
  progressOf,
  TUNNEL_ATTEMPTS,
} from "../../src/teacherHost/tunnelAttempts";

describe("tunnel attempts", () => {
  it("starts the fallback ladder at the preferred attempt and wraps", () => {
    expect(orderedAttempts(0).map(({ index }) => index)).toEqual([0, 1, 2]);
    expect(orderedAttempts(1).map(({ index }) => index)).toEqual([1, 2, 0]);
    expect(orderedAttempts(2).map(({ index }) => index)).toEqual([2, 0, 1]);
    expect(orderedAttempts(-1).map(({ index }) => index)).toEqual([0, 1, 2]);
  });

  it("describes the current attempt position", () => {
    expect(progressOf(TUNNEL_ATTEMPTS[0], 0)).toEqual({
      attempt: 1,
      total: 3,
      protocol: "quic",
      ipv4: false,
    });
    expect(progressOf(TUNNEL_ATTEMPTS[2], 1)).toEqual({
      attempt: 2,
      total: 3,
      protocol: "http2",
      ipv4: true,
    });
  });
});
