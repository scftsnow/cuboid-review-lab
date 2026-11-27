import { useEffect, useState } from "react";
import { gradeSketch, type SketchEdgeMap } from "../geometry/sketch";
import { SketchModelView } from "./SketchModelView";
import { SketchBoard } from "./SketchBoard";
import { hintFor, reasonFor } from "./sketchFeedback";
import { renderLessonVisual } from "./lessonVisual";
import {
  POINTS,
  QUESTIONS,
  TARGET,
  VIEW,
  type BoardStep,
} from "./sketchExercises";
import { TOPICS } from "./topics";
import type { LessonProps, LessonSubmission } from "./TopicPlayer";

const SKETCH = TOPICS.SKETCH;
const STEPS = SKETCH.stepIds;
const VIEW_STEP = STEPS[0];
const PREDICT_STEP = STEPS[1];
const FIX_STEP = STEPS[2];
const PARTIAL_STEP = STEPS[3];
const FULL_STEP = STEPS[4];
const FIXED_EDGES: SketchEdgeMap = QUESTIONS.full.question.answer ?? {};
const PARTIAL_QUIZ_ID = SKETCH.quizzes.find(
  (quiz) => quiz.kind === "sketch-partial",
)?.id;
const FULL_QUIZ_ID = SKETCH.quizzes.find(
  (quiz) => quiz.kind === "sketch-full",
)?.id;
const stepInstruction: Readonly<Record<string, string>> = {
  "sketch-view":
    "겨냥도는 상자처럼 생긴 입체의 모양을 종이에 나타낸 그림이에요. 앞면, 윗면, 오른쪽 면을 볼 수 있는 자리에서 모형과 그림을 비교해 보세요.",
  "sketch-predict":
    "상자 뒤쪽 아래 왼쪽 꼭짓점에 모이는 모서리 세 개가 이 자리에서 보일까요? 먼저 예상하고 그림을 열어 보세요.",
  "sketch-fix":
    "앞면 오른쪽 모서리가 점선으로 그려져 있어요. 그 선을 누르고 알맞은 선 종류로 바꿔 보세요.",
  "sketch-partial":
    "앞면 왼쪽 모서리와 앞쪽 아래 왼쪽 꼭짓점에서 뒤로 이어지는 모서리가 빠졌어요. 실선과 점선을 골라 두 모서리를 이어 보세요.",
  "sketch-full":
    "앞면부터 그리고, 윗면과 오른쪽 면에 보이는 모서리를 이어 보세요. 마지막으로 뒤쪽 아래 왼쪽 꼭짓점에 모이는 세 모서리를 점선으로 그리세요.",
};

function boardStepFor(stepId: string): BoardStep | null {
  if (stepId === FIX_STEP) return "repair";
  if (stepId === PARTIAL_STEP) return "partial";
  if (stepId === FULL_STEP) return "full";
  return null;
}

export function SketchLesson({
  topicId,
  stepId,
  quizId,
  onSubmit,
  visualTarget,
  studyDisplay,
}: LessonProps) {
  const boardStep = boardStepFor(stepId);
  const config = boardStep === null ? null : QUESTIONS[boardStep];
  const [edges, setEdges] = useState<SketchEdgeMap>(
    () => config?.initial ?? {},
  );
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    setEdges(config?.initial ?? {});
    setRevealed(false);
  }, [config]);

  const expectedQuizId =
    boardStep === "partial"
      ? PARTIAL_QUIZ_ID
      : boardStep === "full"
        ? FULL_QUIZ_ID
        : undefined;
  const isQuizBoard = boardStep === "partial" || boardStep === "full";
  const wiringError =
    topicId !== SKETCH.id ||
    STEPS.length !== 5 ||
    !STEPS.includes(stepId) ||
    (isQuizBoard &&
      (expectedQuizId === undefined ||
        quizId !== expectedQuizId ||
        typeof onSubmit !== "function"));

  if (wiringError) {
    return (
      <section
        data-testid="sketch-lesson"
        data-topic="SKETCH"
        data-step={stepId}
        data-code="SKETCH_WIRING_ERROR"
        role="alert"
      >
        <h2>겨냥도 연결을 찾을 수 없습니다</h2>
        <p>주제, 단계와 문제 ID를 확인한 뒤 다시 열어 주세요.</p>
      </section>
    );
  }

  function submitAnswer(): void {
    if (config === null || boardStep === null || !isQuizBoard) return;
    if (!quizId || typeof onSubmit !== "function") return;
    const grade = gradeSketch(config.question, edges);
    const reason = reasonFor(grade, edges);
    const result: LessonSubmission = {
      quizId,
      correct: grade.ok,
      reason,
      hint: grade.ok ? undefined : hintFor(reason, grade),
    };
    onSubmit(result);
  }

  const showModel = stepId === VIEW_STEP || stepId === PREDICT_STEP;
  const repairGrade =
    boardStep === "repair" && config !== null
      ? gradeSketch(config.question, edges)
      : null;

  return (
    <section
      data-testid="sketch-lesson"
      data-topic="SKETCH"
      data-step={stepId}
      aria-label="겨냥도 학습"
    >
      <header>
        {!visualTarget ? <h2>겨냥도 · {SKETCH.titleKo}</h2> : null}
        <p>{stepInstruction[stepId]}</p>
      </header>

      {showModel
        ? renderLessonVisual(
            <SketchModelView studyDisplay={studyDisplay} />,
            studyDisplay ? null : visualTarget,
          )
        : null}

      {stepId === VIEW_STEP
        ? renderLessonVisual(
            <section data-testid="sketch-view" aria-label="기준 시점 관찰">
              <SketchBoard
                points={POINTS}
                lockedEdges={FIXED_EDGES}
                edges={FIXED_EDGES}
                disabled
                target={TARGET}
                fixedView={VIEW}
              />
            </section>,
            studyDisplay ? null : visualTarget,
          )
        : null}

      {stepId === PREDICT_STEP ? (
        <section data-testid="sketch-predict" aria-label="가림 예상">
          <button
            type="button"
            data-testid="sketch-reveal"
            aria-pressed={revealed}
            onClick={() => setRevealed((value) => !value)}
          >
            {revealed ? "겨냥도 숨기기" : "겨냥도로 확인하기"}
          </button>
          {revealed ? (
            <p>
              그 꼭짓점에서 이어지는 세 모서리는 상자에 가려져요. 그래서 그림에
              점선으로 나타내요.
            </p>
          ) : null}
          {revealed
            ? renderLessonVisual(
                <SketchBoard
                  points={POINTS}
                  lockedEdges={FIXED_EDGES}
                  edges={FIXED_EDGES}
                  disabled
                  target={TARGET}
                  fixedView={VIEW}
                />,
                studyDisplay ? null : visualTarget,
              )
            : null}
        </section>
      ) : null}

      {config !== null && boardStep !== null
        ? renderLessonVisual(
            <section
              data-testid={"sketch-" + boardStep}
              data-problem={boardStep}
              aria-label="점판 활동"
            >
              <SketchBoard
                points={POINTS}
                lockedEdges={config.locked}
                edges={edges}
                onEdgesChange={setEdges}
                target={TARGET}
                fixedView={VIEW}
              />
            </section>,
            visualTarget,
          )
        : null}

      {repairGrade !== null ? (
        <p data-testid="sketch-repair-guidance" role="status">
          {repairGrade.ok
            ? "맞아요. 앞면 오른쪽 모서리가 보이므로 실선이에요."
            : "앞면 오른쪽 모서리는 이 자리에서 보여요."}
        </p>
      ) : null}

      {isQuizBoard ? (
        <button
          type="button"
          data-testid="sketch-submit"
          onClick={submitAnswer}
        >
          제출하기
        </button>
      ) : null}
    </section>
  );
}

export default SketchLesson;
