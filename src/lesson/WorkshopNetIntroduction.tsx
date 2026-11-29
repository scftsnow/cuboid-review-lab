import type { LessonProps } from "./TopicPlayer";
import { NetBoard } from "./NetBoard";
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
  const { match: example } = workshopNetCases(kind);
  return (
    <>
      <p>{netStepPrompt(stepId, kind)}</p>
      {renderLessonVisual(
        <NetBoard
          kind={kind}
          sideLengths={example.sideLengths}
          layout={example}
          editable={false}
          workshopParts
        />,
        visualTarget,
      )}
      <button type="button" onClick={onPracticeComplete}>
        다음 활동
      </button>
    </>
  );
}
