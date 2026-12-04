import { useMemo, useRef, useState } from "react";
import { foldNetLayout } from "../geometry/netFold";
import type { NetLayout } from "../geometry/netLayout";
import FoldView, { WORKSHOP_NET_STUDY_SCALE } from "../scene/FoldView";
import { PracticeResultDialog } from "./LessonResultDialog";
import type { LessonProps } from "./TopicPlayer";
import { WorkshopNetDraw } from "./WorkshopNetDraw";
import { renderLessonVisual } from "./lessonVisual";
import { useNetFoldMotion } from "./useNetFoldMotion";
import type { WorkshopDrawingCase } from "./workshopNetDrawingCases";
import type { FoldableDrawing } from "./workshopNetDrawing";

type Props = Pick<
  LessonProps,
  "visualTarget" | "toolTarget" | "studyDisplay"
> & {
  drawCases: readonly [WorkshopDrawingCase, WorkshopDrawingCase];
  onComplete: (layout: NetLayout) => void;
};
type AcceptedDrawing = Extract<FoldableDrawing, { ok: true }>;

export function WorkshopNetBuild({
  drawCases,
  onComplete,
  visualTarget,
  toolTarget,
  studyDisplay,
}: Props) {
  const [problemIndex, setProblemIndex] = useState<0 | 1>(0);
  const [attempt, setAttempt] = useState<AcceptedDrawing | null>(null);
  const [rejection, setRejection] = useState<string | null>(null);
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
      if (problemIndex === 0) {
        setShowCorrectFeedback(true);
        return;
      }
      if (completionSent.current) return;
      if (!attempt) return;
      completionSent.current = true;
      onComplete(attempt.layout);
    },
    { foldedHoldMs: 2000 },
  );

  function check(result: FoldableDrawing) {
    if (!result.ok) {
      setAttempt(null);
      setRejection(result.message);
      return;
    }
    setRejection(null);
    setFoldHeld(false);
    setAttempt(result);
    motion.fold();
  }

  function edit() {
    motion.reset();
    setAttempt(null);
    setRejection(null);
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
            studyScale={WORKSHOP_NET_STUDY_SCALE}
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
      {rejection !== null && (
        <PracticeResultDialog
          correct={false}
          explanation={rejection}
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
