import { useState } from "react";
import { renderLessonVisual } from "../lesson/lessonVisual";
import { useWorkshopSolid, type WorkshopModel } from "./useWorkshopSolid";
import { workshopFigures } from "./workshopSolids";

const examples = [workshopFigures[0], workshopFigures[1]] as const;

export function WorkshopSolidView({
  model,
  toolTarget,
}: {
  model: WorkshopModel;
  toolTarget?: HTMLElement | null;
}) {
  const [id, setId] = useState<(typeof examples)[number]["id"]>(examples[0].id);
  useWorkshopSolid(model, id);

  return (
    <div className="workbench-controls">
      <p>직육면체는 직사각형 여섯 면으로 둘러싸인 입체도형이에요.</p>
      <p>정육면체는 여섯 면이 모두 크기가 같은 정사각형인 직육면체예요.</p>
      {renderLessonVisual(
        <div className="workbench-row" role="group" aria-label="도형 바꾸기">
          {examples.map((example) => (
            <button
              key={example.id}
              type="button"
              aria-pressed={id === example.id}
              onClick={() => setId(example.id)}
            >
              {example.answer}
            </button>
          ))}
        </div>,
        toolTarget,
      )}
    </div>
  );
}
