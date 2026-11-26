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
  const [notice, setNotice] = useState<string>();
  const [firstCompletion, setFirstCompletion] = useState(false);
  const complete = found.length === workshopPartIds.length;
  const selected = found.filter((id) => isWorkshopPart(kind, id));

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

  useEffect(() => {
    if (!notice || activeKind(found) === kind) return;
    const timer = window.setTimeout(() => {
      setProgress((current) => ({ ...current, kind: activeKind(found) }));
      setNotice(undefined);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [found, kind, notice]);

  function pick(id: string) {
    if (complete || found.includes(id) || !isWorkshopPart(kind, id)) return;
    const next = [...found, id];
    saveFoundParts(next);
    setProgress({ found: next, kind });
    if (workshopParts[kind].every((part) => next.includes(part))) {
      setNotice(
        `✓ ${workshopPartLabels[kind]} ${workshopParts[kind].length}개를 모두 찾았어요!`,
      );
      if (next.length === workshopPartIds.length) setFirstCompletion(true);
    }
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
      <div role="status" aria-live="polite">
        {complete && firstCompletion ? (
          <p
            className="workshop-feedback"
            key="complete"
            data-outcome="correct"
          >
            ✓ 정답입니다! 구성 요소를 모두 찾았어요.
          </p>
        ) : notice ? (
          <p className="workshop-feedback" key={notice} data-outcome="correct">
            {notice}
          </p>
        ) : null}
      </div>
    </div>
  );
}
