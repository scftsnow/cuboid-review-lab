import { useEffect, useState } from "react";
import type { SolidLabel } from "../geometry/solid";
import { PracticeResultDialog } from "../lesson/LessonResultDialog";
import { renderLessonVisual } from "../lesson/lessonVisual";
import {
  readClassifiedCount,
  saveClassifiedCount,
} from "../progress/workshopPractice";
import { useWorkshopSolid, type WorkshopModel } from "./useWorkshopSolid";
import { workshopFigures, type WorkshopFigureId } from "./workshopSolids";

const answers: readonly SolidLabel[] = ["직육면체", "정육면체", "그 외"];
const cubeAnswers: readonly SolidLabel[] = ["직육면체", "정육면체"];
const total = workshopFigures.length;
const correctExplanations: Record<WorkshopFigureId, string> = {
  "solid-cuboid": "직사각형 여섯 면이에요.",
  "solid-cube": "모든 면이 같은 정사각형이라 정육면체이자 직육면체예요.",
  "workshop-hexahedron": "직사각형 여섯 면이 아니에요.",
  "solid-triangular-prism": "삼각형 면이 있는 기둥이에요.",
};

export function WorkshopClassification({
  model,
  toolTarget,
  onComplete,
}: {
  model: WorkshopModel;
  toolTarget?: HTMLElement | null;
  onComplete: () => void;
}) {
  const [solved, setSolved] = useState(() => readClassifiedCount(total));
  const [selectedCubeAnswers, setSelectedCubeAnswers] = useState<
    readonly SolidLabel[]
  >([]);
  const [outcome, setOutcome] = useState<"correct" | "incorrect" | null>(
    solved === total ? "correct" : null,
  );
  const question = Math.min(solved, total - 1);
  const figure = workshopFigures[question];
  const isCubeQuestion = figure.id === "solid-cube";
  const needsAnotherName =
    isCubeQuestion && selectedCubeAnswers.length === 1 && outcome !== "correct";
  useWorkshopSolid(model, figure.id);

  useEffect(() => {
    setSelectedCubeAnswers([]);
  }, [solved]);

  function advance() {
    if (solved + 1 >= total) {
      onComplete();
      saveClassifiedCount(0);
      return;
    }
    setSolved(solved + 1);
    setOutcome(null);
  }

  function answer(choice: SolidLabel) {
    if (outcome === "correct") return;

    if (isCubeQuestion) {
      if (!cubeAnswers.includes(choice)) {
        setOutcome("incorrect");
        return;
      }
      if (selectedCubeAnswers.includes(choice)) return;

      const nextAnswers = [...selectedCubeAnswers, choice];
      setSelectedCubeAnswers(nextAnswers);
      if (nextAnswers.length < cubeAnswers.length) {
        setOutcome(null);
        return;
      }
    } else if (choice !== figure.answer) {
      setOutcome("incorrect");
      return;
    }
    saveClassifiedCount(solved + 1);
    setOutcome("correct");
  }

  return (
    <div className="workbench-controls">
      <p>
        도형을 돌려 보고 알맞은 이름을 골라요. 알맞은 이름이 두 개면 둘 다
        골라요.
      </p>
      <p className="workshop-question" aria-label="분류 문제 진행">
        문제 {question + 1} / {total}
      </p>
      {renderLessonVisual(
        <div className="workbench-row" role="group" aria-label="정답 고르기">
          {answers.map((choice) => (
            <button
              key={choice}
              type="button"
              disabled={outcome === "correct"}
              onClick={() => answer(choice)}
              aria-pressed={
                isCubeQuestion
                  ? selectedCubeAnswers.includes(choice)
                  : undefined
              }
            >
              {choice}
            </button>
          ))}
        </div>,
        toolTarget,
      )}
      <div role="status" aria-live="polite">
        {needsAnotherName && !outcome ? (
          <p>알맞은 이름을 하나 더 골라요.</p>
        ) : null}
      </div>
      {outcome ? (
        <PracticeResultDialog
          correct={outcome === "correct"}
          explanation={
            outcome === "correct"
              ? correctExplanations[figure.id]
              : "도형을 다시 살펴보고 골라 보세요."
          }
          onConfirm={outcome === "correct" ? advance : () => setOutcome(null)}
        />
      ) : null}
    </div>
  );
}
