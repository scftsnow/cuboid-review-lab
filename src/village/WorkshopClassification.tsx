import { useEffect, useState } from "react";
import type { SolidLabel } from "../geometry/solid";
import {
  readClassifiedCount,
  saveClassifiedCount,
} from "../progress/workshopPractice";
import { useWorkshopSolid, type WorkshopModel } from "./useWorkshopSolid";
import { workshopFigures } from "./workshopSolids";

const answers: readonly SolidLabel[] = ["직육면체", "정육면체", "그 외"];
const total = workshopFigures.length;

export function WorkshopClassification({
  model,
  onComplete,
}: {
  model: WorkshopModel;
  onComplete: () => void;
}) {
  const [solved, setSolved] = useState(() => readClassifiedCount(total));
  const [outcome, setOutcome] = useState<"correct" | "incorrect" | null>(
    solved === total ? "correct" : null,
  );
  const question = Math.min(solved, total - 1);
  const figure = workshopFigures[question];
  useWorkshopSolid(model, figure.id);

  useEffect(() => {
    if (outcome !== "correct") return;
    const timer = window.setTimeout(() => {
      if (solved + 1 >= total) {
        onComplete();
        saveClassifiedCount(0);
        return;
      }
      setSolved(solved + 1);
      setOutcome(null);
    }, 750);
    return () => window.clearTimeout(timer);
  }, [onComplete, outcome, solved]);

  function answer(choice: SolidLabel) {
    if (outcome === "correct") return;
    if (choice !== figure.answer) {
      setOutcome("incorrect");
      return;
    }
    saveClassifiedCount(solved + 1);
    setOutcome("correct");
  }

  return (
    <div className="workbench-controls">
      <p>도형을 돌려 보고 알맞은 이름을 골라요.</p>
      <p className="workshop-question" aria-label="분류 문제 진행">
        문제 {question + 1} / {total}
      </p>
      <div className="workbench-row" role="group" aria-label="정답 고르기">
        {answers.map((choice) => (
          <button
            key={choice}
            type="button"
            disabled={outcome === "correct"}
            onClick={() => answer(choice)}
          >
            {choice}
          </button>
        ))}
      </div>
      <div role="status" aria-live="polite">
        {outcome ? (
          <p className="workshop-feedback" data-outcome={outcome}>
            {outcome === "correct"
              ? "✓ 정답입니다!"
              : "도형을 다시 살펴보고 골라 보세요."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
