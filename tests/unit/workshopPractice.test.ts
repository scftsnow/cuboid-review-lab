import { afterEach, expect, it, vi } from "vitest";
import {
  readFoundParts,
  saveFoundParts,
} from "../../src/progress/workshopPractice";

const storageKey = "boxcraft.workshop.found-parts.v2";

afterEach(() => vi.unstubAllGlobals());

it("restores existing selections and records whether their result is still open", () => {
  const values = new Map([[storageKey, JSON.stringify(["front", "back"])]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  const ids = ["front", "back"];
  expect(readFoundParts(ids)).toEqual({ ids, reviewId: null });
  saveFoundParts({ ids, reviewId: "back" });
  expect(readFoundParts(ids)).toEqual({ ids, reviewId: "back" });
  saveFoundParts({ ids, reviewId: null });
  expect(readFoundParts(ids)).toEqual({ ids, reviewId: null });
});
