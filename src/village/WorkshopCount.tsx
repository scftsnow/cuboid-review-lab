import { useState, type FormEvent } from "react";
import { renderLessonVisual } from "../lesson/lessonVisual";
import { useWorkshopSolid, type WorkshopModel } from "./useWorkshopSolid";
import {
  workshopPartKinds,
  workshopPartLabels,
  workshopParts,
  isWorkshopPart,
  type WorkshopPartKind,
} from "./workshopSolids";

export function WorkshopCount({
  model,
  toolTarget,
  onSubmit,
}: {
  model: WorkshopModel;
  toolTarget?: HTMLElement | null;
  onSubmit: (correct: boolean) => void;
}) {
  const [activeKind, setKind] = useState<WorkshopPartKind>("face");
  const [found, setFound] = useState<
    Partial<Record<WorkshopPartKind, string[]>>
  >({});
  const [values, setValues] = useState<
    Partial<Record<WorkshopPartKind, string>>
  >({});
  const chosen = found[activeKind] ?? [];
  useWorkshopSolid(model, "solid-cuboid", {
    selected: chosen,
    canPick: (id) => isWorkshopPart(activeKind, id),
    onPick(id) {
      const next = chosen.includes(id)
        ? chosen.filter((previous) => previous !== id)
        : [...chosen, id];
      setFound({ ...found, [activeKind]: next });
      setValues({ ...values, [activeKind]: String(next.length) });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answers = new FormData(event.currentTarget);
    const correct = workshopPartKinds.every((kind) => {
      const value = answers.get(kind);
      return (
        typeof value === "string" &&
        /^\d+$/.test(value) &&
        Number(value) === workshopParts[kind].length
      );
    });
    onSubmit(correct);
  }

  return (
    <>
      <p>
        아래에서 셀 항목을 고르고 도형에서 하나씩 눌러 보세요. 개수를 직접
        적어도 돼요.
      </p>
      {renderLessonVisual(
        <form
          className="workbench-controls"
          aria-label="구성 요소 개수 입력"
          onSubmit={submit}
        >
          <div className="workshop-count-inputs">
            {workshopPartKinds.map((kind) => (
              <div className="workshop-count-field" key={kind}>
                <button
                  type="button"
                  aria-pressed={kind === activeKind}
                  onClick={() => setKind(kind)}
                >
                  {workshopPartLabels[kind]}
                </button>
                <input
                  name={kind}
                  aria-label={workshopPartLabels[kind]}
                  value={values[kind] ?? ""}
                  onFocus={() => setKind(kind)}
                  onChange={(event) =>
                    setValues({ ...values, [kind]: event.target.value })
                  }
                  inputMode="numeric"
                  pattern="[0-9]+"
                  autoComplete="off"
                  required
                />
              </div>
            ))}
          </div>
          <button type="submit" className="workbench-primary">
            세기 제출
          </button>
        </form>,
        toolTarget,
      )}
    </>
  );
}
