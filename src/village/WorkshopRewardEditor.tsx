import { useState, type ReactNode } from "react";
import { updateWorkshopRewardPart } from "../progress/workshopRewardInventory";
import type { WorkshopPart } from "../progress/workshopParts";
import { WorkshopFaceEditor } from "./WorkshopFaceEditor";
import {
  WorkshopPartControls,
  workshopPartGesture,
} from "./WorkshopPartControls";
import { WorkshopWorkbench } from "./WorkshopWorkbench";
import { useWorkshopPartEditor } from "./useWorkshopPartEditor";
import type { VillageWorld } from "./villageScene";

export function WorkshopRewardEditor({
  model,
  parts,
  onClose,
  saveAndCloseLabel,
}: {
  model: VillageWorld["model"];
  parts: readonly WorkshopPart[];
  onClose: () => void;
  saveAndCloseLabel?: string;
}) {
  const [selected, setSelected] = useState(0);
  const [stock, setStock] = useState(parts);
  const part = stock[selected];
  return (
    <RewardPartEditor
      key={part.id}
      model={model}
      part={part}
      onClose={onClose}
      saveAndCloseLabel={saveAndCloseLabel}
      onSaved={(saved) =>
        setStock((current) =>
          current.map((entry) => (entry.id === saved.id ? saved : entry)),
        )
      }
      picker={
        stock.length > 1 ? (
          <div
            className="workbench-row"
            role="group"
            aria-label="꾸밀 박스 선택"
          >
            {stock.map((entry, index) => (
              <button
                type="button"
                key={entry.id}
                data-reward-part-id={entry.id}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
              >
                박스 {index + 1}
              </button>
            ))}
          </div>
        ) : null
      }
    />
  );
}

function RewardPartEditor({
  model,
  part,
  picker,
  onClose,
  onSaved,
  saveAndCloseLabel,
}: {
  model: VillageWorld["model"];
  part: WorkshopPart;
  picker: ReactNode;
  onClose: () => void;
  onSaved: (part: WorkshopPart) => void;
  saveAndCloseLabel?: string;
}) {
  const [lengths, setLengths] = useState(part.dimensions);
  const { faces, toolbar } = useWorkshopPartEditor(model, lengths, part.faces);
  const [message, setMessage] = useState("");

  function save() {
    const update = {
      id: part.id,
      dimensions: lengths,
      faces,
    };
    const result = updateWorkshopRewardPart(update);
    if (result.ok) {
      if (saveAndCloseLabel) {
        onClose();
        return;
      }
      onSaved(update);
    }
    setMessage(
      result.ok
        ? "박스를 저장했어요."
        : "박스를 저장하지 못했어요. 다시 시도해 주세요.",
    );
  }

  return (
    <WorkshopWorkbench
      label="내 박스 꾸미기"
      title="명예의 전당"
      onClose={onClose}
      visual={
        <span className="workbench-gesture">
          {workshopPartGesture[toolbar.mode]}
        </span>
      }
    >
      <h2>내 박스 꾸미기</h2>
      {picker}
      <p>가로, 세로, 높이를 정하고 여섯 면을 색칠하거나 그려 보세요.</p>
      <WorkshopPartControls lengths={lengths} onChange={setLengths} />
      <WorkshopFaceEditor {...toolbar} />
      <button type="button" className="workbench-primary" onClick={save}>
        {saveAndCloseLabel ?? "저장"}
      </button>
      {message ? <p role="status">{message}</p> : null}
    </WorkshopWorkbench>
  );
}
