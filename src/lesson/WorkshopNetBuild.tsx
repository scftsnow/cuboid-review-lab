import { useMemo, useRef, useState, type ComponentProps } from "react";
import { foldNetLayout } from "../geometry/netFold";
import type { NetLayout } from "../geometry/netLayout";
import FoldView from "../scene/FoldView";
import { PracticeResultDialog } from "./LessonResultDialog";
import type { LessonProps } from "./TopicPlayer";
import { WorkshopNetDraw } from "./WorkshopNetDraw";
import { renderLessonVisual } from "./lessonVisual";
import { useNetFoldMotion } from "./useNetFoldMotion";
import type { FoldableDrawing } from "./workshopNetDrawing";

type WorkshopDrawingCase = Pick<
  ComponentProps<typeof WorkshopNetDraw>,
  "layout" | "missingFaces"
>;

type Props = Pick<
  LessonProps,
  "visualTarget" | "toolTarget" | "studyDisplay"
> & {
  drawCases: readonly [WorkshopDrawingCase, WorkshopDrawingCase];
  onComplete: (layout: NetLayout) => void;
};

export function WorkshopNetBuild({
  drawCases,
  onComplete,
  visualTarget,
  toolTarget,
  studyDisplay,
}: Props) {
  const [problemIndex, setProblemIndex] = useState<0 | 1>(0);
  const [attempt, setAttempt] = useState<FoldableDrawing | null>(null);
  const [foldHeld, setFoldHeld] = useState(false);
  const [showCorrectFeedback, setShowCorrectFeedback] = useState(false);
  const completionSent = useRef(false);
  const fold = useMemo(
    () => (attempt ? foldNetLayout(attempt.layout) : null),
    [attempt],
  );
  const motion = useNetFoldMotion(
    (endpoint) => {
      if (endpoint !== 1) return;
      setFoldHeld(true);
      if (!attempt?.ok) return;
      if (problemIndex === 0) {
        setShowCorrectFeedback(true);
        return;
      }
      if (completionSent.current) return;
      completionSent.current = true;
      onComplete(attempt.layout);
    },
    { foldedHoldMs: 2000 },
  );

  function check(result: FoldableDrawing) {
    setFoldHeld(false);
    setAttempt(result);
    motion.fold();
  }

  function edit() {
    motion.reset();
    setAttempt(null);
    setFoldHeld(false);
    setShowCorrectFeedback(false);
  }

  function continueToSecondProblem() {
    edit();
    setProblemIndex(1);
  }

  return (
    <>
      <p role="status">문제 {problemIndex + 1}/2</p>
      <WorkshopNetDraw
        key={problemIndex}
        {...drawCases[problemIndex]}
        hidden={!!attempt}
        onCheck={check}
        visualTarget={visualTarget}
        toolTarget={toolTarget}
      />
      {attempt &&
        renderLessonVisual(
          <FoldView
            layout={attempt.layout}
            foldResult={fold}
            foldProgress={motion.progress}
            studyDisplay={studyDisplay}
            studyScale={1.8}
            readOnly
          />,
          visualTarget,
        )}
      {attempt &&
        renderLessonVisual(
          !foldHeld ? (
            <p role="status">
              {motion.progress < 1
                ? "그린 전개도를 접고 있어요."
                : "접힌 모양을 살펴봐요."}
            </p>
          ) : (
            <button type="button" onClick={edit}>
              그림으로 돌아가기
            </button>
          ),
          toolTarget,
        )}
      {attempt?.ok === false && foldHeld && (
        <PracticeResultDialog
          correct={false}
          explanation={attempt.message}
          onConfirm={edit}
        />
      )}
      {showCorrectFeedback && problemIndex === 0 && (
        <PracticeResultDialog
          correct
          explanation="좋아요! 다음 전개도도 그려 보세요."
          onConfirm={continueToSecondProblem}
        />
      )}
    </>
  );
}
