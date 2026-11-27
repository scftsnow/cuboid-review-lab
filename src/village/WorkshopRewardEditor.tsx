import { useState } from "react";
import {
  readWorkshopRewardLedger,
  updateWorkshopRewardPart,
} from "../progress/workshopRewardInventory";
import { findRewardRuleByTopic } from "../progress/workshopRewardRules";
import type { WorkshopPart } from "../progress/workshopParts";
import { WorkshopFaceEditor } from "./WorkshopFaceEditor";
import {
  WorkshopPartControls,
  workshopPartGesture,
} from "./WorkshopPartControls";
import { WorkshopWorkbench } from "./WorkshopWorkbench";
import { useWorkshopPartEditor } from "./useWorkshopPartEditor";
import type { VillageWorld } from "./villageScene";

export function findSketchReward() {
  const id = findRewardRuleByTopic("SKETCH")?.parts[0]?.id;
  return readWorkshopRewardLedger().parts.find((part) => part.id === id);
}

export function WorkshopRewardEditor({
  model,
  part,
  onClose,
}: {
  model: VillageWorld["model"];
  part: WorkshopPart;
  onClose: () => void;
}) {
  const [lengths, setLengths] = useState(part.dimensions);
  const { faces, toolbar } = useWorkshopPartEditor(model, lengths, part.faces);
  const [message, setMessage] = useState("");

  function save() {
    const result = updateWorkshopRewardPart({
      id: part.id,
      dimensions: lengths,
      faces,
    });
    setMessage(
      result.ok
        ? "파츠를 저장했어요."
        : "파츠를 저장하지 못했어요. 다시 시도해 주세요.",
    );
  }

  return (
    <WorkshopWorkbench
      label="받은 파츠 꾸미기"
      title="겨냥도"
      onClose={onClose}
      visual={
        <span className="workbench-gesture">
          {workshopPartGesture[toolbar.mode]}
        </span>
      }
    >
      <h2>받은 파츠 꾸미기</h2>
      <p>가로, 세로, 높이를 정하고 여섯 면을 색칠하거나 그려 보세요.</p>
      <WorkshopPartControls lengths={lengths} onChange={setLengths} />
      <WorkshopFaceEditor {...toolbar} />
      <button type="button" className="workbench-primary" onClick={save}>
        저장
      </button>
      {message ? <p role="status">{message}</p> : null}
    </WorkshopWorkbench>
  );
}
