import type { FaceId } from "../geometry/faceRelations";

export type PairPracticeSolid = "cuboid" | "cube";
export type PairPracticeFeedback = "idle" | "wrong-pair" | "already-found";
export type BasePair = readonly [FaceId, FaceId];

export interface BasePairPractice {
  solid: PairPracticeSolid;
  firstFace: FaceId | null;
  pairs: readonly BasePair[];
  feedback: PairPracticeFeedback;
  found: number;
}

function hasPair(
  pairs: readonly BasePair[],
  first: FaceId,
  second: FaceId,
): boolean {
  return pairs.some(
    (pair) =>
      (pair[0] === first && pair[1] === second) ||
      (pair[0] === second && pair[1] === first),
  );
}

function withFeedback(
  state: BasePairPractice,
  feedback: PairPracticeFeedback,
): BasePairPractice {
  return { ...state, feedback };
}

export function createBasePairPractice(): BasePairPractice {
  return {
    solid: "cuboid",
    firstFace: null,
    pairs: [],
    feedback: "idle",
    found: 0,
  };
}

export function selectBasePair(
  state: BasePairPractice,
  faceId: FaceId,
  oppositeFaceId: FaceId | null,
): BasePairPractice {
  if (faceId.length === 0 || faceId === oppositeFaceId) {
    return withFeedback(state, "wrong-pair");
  }

  if (state.firstFace === null) {
    if (
      oppositeFaceId !== null &&
      hasPair(state.pairs, faceId, oppositeFaceId)
    ) {
      return withFeedback(state, "already-found");
    }
    return { ...state, firstFace: faceId, feedback: "idle" };
  }

  if (faceId === state.firstFace || oppositeFaceId !== state.firstFace) {
    return withFeedback(state, "wrong-pair");
  }

  if (hasPair(state.pairs, state.firstFace, faceId)) {
    return { ...state, firstFace: null, feedback: "already-found" };
  }

  const pair: BasePair = [state.firstFace, faceId];
  const pairs = [...state.pairs, pair];
  return {
    ...state,
    firstFace: null,
    pairs,
    feedback: "idle",
    found: pairs.length,
  };
}

export function advanceBasePairPractice(
  state: BasePairPractice,
): BasePairPractice {
  const complete =
    state.solid === "cuboid" && (state.found === 3 || state.pairs.length === 3);
  if (!complete) {
    return state;
  }

  return {
    solid: "cube",
    firstFace: null,
    pairs: [],
    feedback: "idle",
    found: 0,
  };
}
