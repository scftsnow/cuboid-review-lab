import { useState, type ReactNode } from "react";
import { TOPICS, type TopicId } from "../lesson/topics";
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

export function readWorkshopRewards(topicId: TopicId): WorkshopPart[] {
  const ids = findRewardRuleByTopic(topicId)?.parts.map(({ id }) => id) ?? [];
  return readWorkshopRewardLedger().parts.filter(({ id }) => ids.includes(id));
}

export function WorkshopRewardEditor({
  model,
  topicId,
  parts,
  onClose,
}: {
  model: VillageWorld["model"];
  topicId: TopicId;
  parts: readonly WorkshopPart[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(0);
  const [stock, setStock] = useState(parts);
  const part = stock[selected];
  return (
    <RewardPartEditor
      key={part.id}
      model={model}
      part={part}
      title={TOPICS[topicId].titleKo}
      onClose={onClose}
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
            aria-label="꾸밀 파츠 선택"
          >
            {stock.map((entry, index) => (
              <button
                type="button"
                key={entry.id}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
              >
                파츠 {index + 1}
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
  title,
  picker,
  onClose,
  onSaved,
}: {
  model: VillageWorld["model"];
  part: WorkshopPart;
  title: string;
  picker: ReactNode;
  onClose: () => void;
  onSaved: (part: WorkshopPart) => void;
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
    if (result.ok) onSaved(update);
    setMessage(
      result.ok
        ? "파츠를 저장했어요."
        : "파츠를 저장하지 못했어요. 다시 시도해 주세요.",
    );
  }

  return (
    <WorkshopWorkbench
      label="받은 파츠 꾸미기"
      title={title}
      onClose={onClose}
      visual={
        <span className="workbench-gesture">
          {workshopPartGesture[toolbar.mode]}
        </span>
      }
    >
      <h2>받은 파츠 꾸미기</h2>
      {picker}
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
