import { useState } from "react";
import { PracticeResultDialog } from "../lesson/LessonResultDialog";
import { readFoundParts, saveFoundParts } from "../progress/workshopPractice";
import { useWorkshopSolid, type WorkshopModel } from "./useWorkshopSolid";
import {
  isWorkshopPart,
  workshopPartIds,
  workshopPartKinds,
  workshopPartLabels,
  workshopParts,
  type WorkshopPartKind,
} from "./workshopSolids";

function activeKind(found: readonly string[]): WorkshopPartKind {
  return (
    workshopPartKinds.find(
      (kind) => !workshopParts[kind].every((part) => found.includes(part)),
    ) ?? "vertex"
  );
}

export function WorkshopParts({
  model,
  onComplete,
}: {
  model: WorkshopModel;
  onComplete: () => void;
}) {
  const [{ found, kind }, setProgress] = useState(() => {
    const saved = readFoundParts(workshopPartIds);
    return { found: saved, kind: activeKind(saved) };
  });
  const complete = found.length === workshopPartIds.length;
  const [showResult, setShowResult] = useState(complete);
  const selected = found.filter((id) => isWorkshopPart(kind, id));

  useWorkshopSolid(model, "solid-cuboid", {
    selected,
    canPick: (id) => isWorkshopPart(kind, id),
    onPick: pick,
  });

  function pick(id: string) {
    if (complete || found.includes(id) || !isWorkshopPart(kind, id)) return;
    const next = [...found, id];
    saveFoundParts(next);
    setProgress({ found: next, kind });
    if (workshopParts[kind].every((part) => next.includes(part)))
      setShowResult(true);
  }

  function confirm() {
    if (complete) {
      onComplete();
      saveFoundParts([]);
      return;
    }
    setProgress({ found, kind: activeKind(found) });
    setShowResult(false);
  }

  return (
    <div className="workbench-controls">
      <p>도형을 돌리며 면, 모서리, 꼭짓점 순서로 하나씩 찾아 눌러 보세요.</p>
      <div className="workbench-row" role="group" aria-label="구성 요소 진행">
        {workshopPartKinds.map((partKind) => (
          <span
            key={partKind}
            aria-current={partKind === kind ? "step" : undefined}
          >
            {workshopPartLabels[partKind]}{" "}
            {
              workshopParts[partKind].filter((part) => found.includes(part))
                .length
            }
            /{workshopParts[partKind].length}
          </span>
        ))}
      </div>
      {showResult ? (
        <PracticeResultDialog
          correct
          explanation={
            complete
              ? "구성 요소를 모두 찾았어요."
              : `${workshopPartLabels[kind]} ${workshopParts[kind].length}개를 모두 찾았어요!`
          }
          onConfirm={confirm}
        />
      ) : null}
    </div>
  );
}
