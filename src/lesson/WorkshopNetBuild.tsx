import { useMemo, useState } from "react";
import { foldNetLayout } from "../geometry/netFold";
import type { NetLayout } from "../geometry/netLayout";
import FoldView from "../scene/FoldView";
import { PracticeResultDialog } from "./LessonResultDialog";
import type { LessonProps } from "./TopicPlayer";
import { WorkshopNetDraw } from "./WorkshopNetDraw";
import { renderLessonVisual } from "./lessonVisual";
import { useNetFoldMotion } from "./useNetFoldMotion";
import type { WorkshopDrawCase } from "./workshopNetCases";
import type { FoldableDrawing } from "./workshopNetDrawing";

type Props = Pick<
  LessonProps,
  "visualTarget" | "toolTarget" | "studyDisplay"
> & {
  drawCase: WorkshopDrawCase;
  onComplete: (layout: NetLayout) => void;
};

export function WorkshopNetBuild({
  drawCase,
  onComplete,
  visualTarget,
  toolTarget,
  studyDisplay,
}: Props) {
  const [attempt, setAttempt] = useState<FoldableDrawing | null>(null);
  const fold = useMemo(
    () => (attempt ? foldNetLayout(attempt.layout) : null),
    [attempt],
  );
  const motion = useNetFoldMotion((endpoint) => {
    if (endpoint === 1 && attempt?.ok) onComplete(attempt.layout);
  });

  function check(result: FoldableDrawing) {
    setAttempt(result);
    motion.fold();
  }

  function edit() {
    motion.reset();
    setAttempt(null);
  }

  return (
    <>
      <WorkshopNetDraw
        {...drawCase}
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
          motion.progress < 1 ? (
            <p role="status">그린 전개도를 접고 있어요.</p>
          ) : (
            <button type="button" onClick={edit}>
              그림으로 돌아가기
            </button>
          ),
          toolTarget,
        )}
      {attempt?.ok === false && motion.progress === 1 && (
        <PracticeResultDialog
          correct={false}
          explanation={attempt.message}
          onConfirm={edit}
        />
      )}
    </>
  );
}
