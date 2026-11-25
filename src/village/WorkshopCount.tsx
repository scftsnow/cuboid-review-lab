import { type FormEvent } from "react";
import { useWorkshopSolid, type WorkshopModel } from "./useWorkshopSolid";
import {
  workshopPartKinds,
  workshopPartLabels,
  workshopParts,
} from "./workshopSolids";

export function WorkshopCount({
  model,
  onSubmit,
}: {
  model: WorkshopModel;
  onSubmit: (correct: boolean) => void;
}) {
  useWorkshopSolid(model, "solid-cuboid");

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
    <form
      className="workbench-controls"
      aria-label="구성 요소 개수 입력"
      onSubmit={submit}
    >
      <p>도형의 면, 모서리, 꼭짓점이 몇 개인지 직접 적어 보세요.</p>
      <div className="workshop-count-inputs">
        {workshopPartKinds.map((kind) => (
          <label key={kind}>
            {workshopPartLabels[kind]}
            <input
              name={kind}
              inputMode="numeric"
              pattern="[0-9]+"
              autoComplete="off"
              required
            />
          </label>
        ))}
      </div>
      <button type="submit" className="workbench-primary">
        세기 제출
      </button>
    </form>
  );
}
