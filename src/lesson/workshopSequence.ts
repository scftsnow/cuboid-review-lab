export type WorkshopStepStatus = "locked" | "current" | "replay";

export type WorkshopSequenceInput = {
  readonly stepIds: readonly string[];
  readonly stepQuizIds: Readonly<Record<string, string>>;
  readonly resumeStepId: string;
  readonly complete: boolean;
  readonly pendingQuizIds: readonly string[];
};

export type WorkshopStepState = {
  readonly stepId: string;
  readonly status: WorkshopStepStatus;
  readonly pendingResult: boolean;
};

export type WorkshopSequence = {
  readonly steps: WorkshopStepState[];
  readonly completeBlock: boolean;
};

function statusAt(
  index: number,
  resumeIndex: number,
  complete: boolean,
): WorkshopStepStatus {
  if (complete) return "replay";
  if (resumeIndex < 0) return "locked";
  if (index < resumeIndex) return "replay";
  return index === resumeIndex ? "current" : "locked";
}

export function getWorkshopSequence(
  input: WorkshopSequenceInput,
): WorkshopSequence {
  const pendingQuizIds = new Set(input.pendingQuizIds);
  const resumeIndex = input.stepIds.indexOf(input.resumeStepId);
  const steps = input.stepIds.map((stepId, index) => {
    const quizId: string | undefined = input.stepQuizIds[stepId];
    return {
      stepId,
      status: statusAt(index, resumeIndex, input.complete),
      pendingResult: quizId !== undefined && pendingQuizIds.has(quizId),
    };
  });
  return {
    steps,
    completeBlock: input.complete && input.stepIds.length > 0,
  };
}
