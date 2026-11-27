import { expect, it } from "vitest";
import {
  ALL_REWARD_IDS,
  ownedRewardIds,
} from "../../src/progress/workshopRewardRules";

it("recognizes the added boxes for owners of the three old single rewards", () => {
  const previous = Array.from(
    { length: 7 },
    (_, i) => "boxcraft-fountain-part-" + (i + 1),
  );
  expect(ownedRewardIds(previous)).toEqual(ALL_REWARD_IDS);
  expect(ownedRewardIds([previous[1]])).toEqual([
    "boxcraft-fountain-part-2",
    "boxcraft-fountain-part-9",
  ]);
  expect(ownedRewardIds([])).toEqual([]);
});
