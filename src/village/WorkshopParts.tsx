import { useEffect, useState } from "react";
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

export function WorkshopParts({
  model,
  onComplete,
}: {
  model: WorkshopModel;
  onComplete: () => void;
}) {
  const [selected, setSelected] = useState(() =>
    readFoundParts(workshopPartIds),
  );
  const [kind, setKind] = useState<WorkshopPartKind>("face");
  const [notice, setNotice] = useState<string>();
  const complete = selected.length === workshopPartIds.length;

  useWorkshopSolid(model, "solid-cuboid", {
    selected,
    canPick: (id) => isWorkshopPart(kind, id),
    onPick: pick,
  });

  useEffect(() => {
    if (!complete) return;
    const timer = window.setTimeout(() => {
      onComplete();
      saveFoundParts([]);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [complete, onComplete]);

  function pick(id: string) {
    if (complete || selected.includes(id) || !isWorkshopPart(kind, id)) return;
    const next = [...selected, id];
    saveFoundParts(next);
    setSelected(next);
    if (workshopParts[kind].every((part) => next.includes(part))) {
      setNotice(
        `✓ ${workshopPartLabels[kind]} ${workshopParts[kind].length}개를 모두 찾았어요!`,
      );
    }
  }

  return (
    <div className="workbench-controls">
      <p>도형을 돌리며 면, 모서리, 꼭짓점을 하나씩 찾아 눌러 보세요.</p>
      <div className="workbench-row" role="group" aria-label="구성 요소 고르기">
        {workshopPartKinds.map((partKind) => (
          <button
            key={partKind}
            type="button"
            aria-pressed={partKind === kind}
            disabled={complete}
            onClick={() => {
              setKind(partKind);
              setNotice(undefined);
            }}
          >
            {workshopPartLabels[partKind]}{" "}
            {
              workshopParts[partKind].filter((part) => selected.includes(part))
                .length
            }
            /{workshopParts[partKind].length}
          </button>
        ))}
      </div>
      <div
        className="workbench-part-grid"
        role="group"
        aria-label={`${workshopPartLabels[kind]} 선택`}
      >
        {workshopParts[kind].map((id, index) => (
          <button
            key={id}
            type="button"
            aria-label={`${workshopPartLabels[kind]} ${index + 1}`}
            aria-pressed={selected.includes(id)}
            disabled={complete}
            onClick={() => pick(id)}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <div role="status" aria-live="polite">
        {complete || notice ? (
          <p
            className="workshop-feedback"
            key={complete ? "complete" : notice}
            data-outcome="correct"
          >
            {complete ? "✓ 정답입니다! 구성 요소를 모두 찾았어요." : notice}
          </p>
        ) : null}
      </div>
    </div>
  );
}
