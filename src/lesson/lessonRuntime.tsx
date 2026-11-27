import * as store from "../progress/store";
import FacesLesson from "./FacesLesson";
import NetLesson from "./NetLesson";
import SketchLesson from "./SketchLesson";
import SolidLesson from "./SolidLesson";
import type {
  LessonProps,
  LessonRegistry,
  LessonSubmission,
  ProgressStore,
} from "./TopicPlayer";
import type { TopicId } from "./topics";

// prettier-ignore
type PendingResult = { awaitingAck: true; quizId?: string; correct: boolean; outcome?: string; reasons: string[]; reasonCodes: string[]; reason?: string; hint?: string };
// prettier-ignore
type SavedResult = { correct?: boolean; reason?: string; reasonCodes?: string[]; outcome?: string; reasons?: string[] };
// prettier-ignore
type NetResults = Record<string,{lastResult:{reasons:readonly string[]}}>;

// prettier-ignore
function toSubmitInput(result: LessonSubmission): store.SubmitInput {
  const codes = Array.isArray(result.reasonCodes) ? result.reasonCodes : [];
  const reasonCodes = [
    ...new Set(
      [...codes, result.reason, result.hint].filter(
        (value): value is string =>
          typeof value === "string" && value.length > 0,
      ),
    ),
  ];
  return {
    quizId: result.quizId,
    stepId: typeof result.stepId === "string" ? result.stepId : undefined,
    correct: result.correct === true,
    reason: result.reason ?? result.hint,
    reasonCodes,
    netLayout: result.netLayout as store.SubmitInput["netLayout"],
    exhibit: result.exhibit as store.SubmitInput["exhibit"],
  };
}

// prettier-ignore
function pendingResult(record: SavedResult): PendingResult {
  const reasonCodes = record.reasonCodes ?? record.reasons ?? [];
  const reason = record.reason ?? reasonCodes[0];
  return {
    awaitingAck: true,
    correct: record.correct ?? record.outcome === "correct",
    outcome: record.outcome,
    reason,
    hint: reason,
    reasons: [...reasonCodes],
    reasonCodes: [...reasonCodes],
  };
}

export const progressStore: ProgressStore = {
  setStep(topicId, stepId) {
    store.setStep(topicId, stepId);
    return true;
  },
  submit(result) {
    store.submit(toSubmitInput(result));
    return true;
  },
  acknowledgeFeedback(quizId) {
    store.acknowledgeFeedback(quizId);
    return true;
  },
  getAcknowledgedQuizIds(topicId) {
    try {
      const results = store.getState().topicStates[topicId as TopicId]?.results;
      if (results === undefined) return [];
      return Object.entries(results)
        .filter(([, record]) => record?.firstAcknowledged === true)
        .map(([quizId]) => quizId);
    } catch {
      return [];
    }
  },
  getPendingResult(topicId, quizId): PendingResult | null {
    try {
      const record =
        store.getState().topicStates[topicId as TopicId]?.results[quizId];
      if (record === undefined || !record.awaitingAck) return null;
      return pendingResult(record.lastResult as SavedResult);
    } catch {
      return null;
    }
  },
  getTopicSummary(topicId) {
    return store.getTopicSummary(topicId);
  },
  isComplete(topicId) {
    return store.isComplete(topicId);
  },
  getNotice() {
    return store.getNotice();
  },
};

function netTopicState(topicId: TopicId) {
  const state = store.getState().topicStates[topicId];
  if (state === undefined) return null;
  const results: NetResults = {};
  for (const [quizId, record] of Object.entries(state.results)) {
    if (record)
      results[quizId] = { lastResult: { reasons: record.lastResult.reasons } };
  }
  return { stepId: state.stepId, results };
}

export function buildLessons(activeTopicId: TopicId): LessonRegistry {
  // prettier-ignore
  const netLesson = (props: LessonProps) => (<NetLesson topicId={props.topicId} stepId={props.stepId} quizId={props.quizId} visualTarget={props.visualTarget} toolTarget={props.toolTarget} studyDisplay={props.studyDisplay} onPracticeComplete={props.onPracticeComplete} topicState={netTopicState(activeTopicId)} onStepChange={store.setStep} onSubmit={(payload) => props.onSubmit({ ...payload })} onAcknowledge={store.acknowledgeFeedback} />);
  return {
    // prettier-ignore
    SOLID: (props: LessonProps) => (<SolidLesson topicId={props.topicId} stepId={props.stepId} quizId={props.quizId} onSubmit={(result) => props.onSubmit({ ...result })} />),
    SKETCH: (props: LessonProps) => <SketchLesson {...props} />,
    FACES: (props: LessonProps) => <FacesLesson {...props} />,
    "NET-C": netLesson,
    "NET-R": netLesson,
  };
}
