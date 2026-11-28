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

const names: Record<WorkshopPartKind, { object: string; subject: string }> = {
  face: { object: "면을", subject: "면이" },
  edge: { object: "모서리를", subject: "모서리가" },
  vertex: { object: "꼭짓점을", subject: "꼭짓점이" },
};

function hasFoundKind(kind: WorkshopPartKind, ids: readonly string[]) {
  return workshopParts[kind].every((id) => ids.includes(id));
}

function currentKind(ids: readonly string[]): WorkshopPartKind {
  return workshopPartKinds.find((kind) => !hasFoundKind(kind, ids)) ?? "vertex";
}

function restoreParts(resumeFinalResult: boolean) {
  if (resumeFinalResult) {
    return { ids: [...workshopPartIds], kind: "vertex" as const, review: true };
  }
  const { ids, reviewId } = readFoundParts(workshopPartIds);
  const pendingKind = reviewId
    ? workshopPartKinds.find(
        (kind) => isWorkshopPart(kind, reviewId) && hasFoundKind(kind, ids),
      )
    : undefined;
  return {
    ids,
    kind: pendingKind ?? currentKind(ids),
    review: pendingKind !== undefined || ids.length === workshopPartIds.length,
  };
}

export function WorkshopParts({
  model,
  resumeFinalResult,
  onComplete,
}: {
  model: WorkshopModel;
  resumeFinalResult: boolean;
  onComplete: () => boolean;
}) {
  const [{ ids, kind, review }, setProgress] = useState(() =>
    restoreParts(resumeFinalResult),
  );
  const [error, setError] = useState<string | null>(null);
  const selected = ids.filter((id) => isWorkshopPart(kind, id));
  const label = workshopPartLabels[kind];
  useWorkshopSolid(model, "solid-cuboid", {
    selected,
    canPick: (id) => !review && isWorkshopPart(kind, id),
    onPick(id) {
      if (review || ids.includes(id) || !isWorkshopPart(kind, id)) return;
      const next = [...ids, id];
      const foundKind = hasFoundKind(kind, next);
      saveFoundParts({ ids: next, reviewId: foundKind ? id : null });
      setProgress({ ids: next, kind, review: foundKind });
    },
  });

  function confirm() {
    if (ids.length === workshopPartIds.length) {
      if (onComplete()) {
        saveFoundParts({ ids: [], reviewId: null });
      } else {
        setError("저장에 실패했습니다. 같은 확인을 다시 눌러 주세요.");
      }
      return;
    }
    saveFoundParts({ ids, reviewId: null });
    setProgress({ ids, kind: currentKind(ids), review: false });
  }

  return (
    <div className="workbench-controls">
      <p>도형을 돌리며 {names[kind].object} 하나씩 눌러 모두 찾아보세요.</p>
      <div className="workbench-row" role="group" aria-label="구성 요소 진행">
        <span aria-current="step">
          찾은 {label} {selected.length}개
        </span>
      </div>
      {review ? (
        <PracticeResultDialog
          correct
          explanation={`직육면체에는 ${names[kind].subject} ${workshopParts[kind].length}개 있어요.`}
          onConfirm={confirm}
          error={error}
        />
      ) : null}
    </div>
  );
}
