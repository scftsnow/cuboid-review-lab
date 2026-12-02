import type { LessonProps } from "./TopicPlayer";
import FoldView, { WORKSHOP_NET_STUDY_SCALE } from "../scene/FoldView";
import { foldNetLayout } from "../geometry/netFold";
import { renderLessonVisual } from "./lessonVisual";
import { netStepPrompt } from "./netLessonGuide";
import { workshopNetCases } from "./workshopNetCases";

export function WorkshopNetIntroduction({
  topicId,
  stepId,
  visualTarget,
  onPracticeComplete,
}: LessonProps) {
  const kind = topicId === "NET-R" ? "cuboid" : "cube";
  const example = workshopNetCases(kind).observe[0];
  return (
    <>
      <p>{netStepPrompt(stepId, kind)}</p>
      {renderLessonVisual(
        <FoldView
          layout={example}
          foldResult={foldNetLayout(example)}
          foldProgress={0}
          studyScale={WORKSHOP_NET_STUDY_SCALE}
          fixedView
          readOnly
        />,
        visualTarget,
      )}
      <button type="button" onClick={onPracticeComplete}>
        다음 활동
      </button>
    </>
  );
}
