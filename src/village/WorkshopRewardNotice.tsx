import { useEffect, useMemo } from "react";
import type { TopicId } from "../lesson/topics";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { findRewardRuleByTopic } from "../progress/workshopRewardRules";
import type { WorkshopModel } from "./useWorkshopSolid";
import { createWorkshopRewardScene } from "./workshopRewardScene";
import { WorkshopWorkbench } from "./WorkshopWorkbench";

export function WorkshopRewardNotice({
  topicId,
  model,
  title,
  onClose,
}: {
  topicId: TopicId;
  model: WorkshopModel;
  title: string;
  onClose: () => void;
}) {
  const parts = useMemo(() => {
    const rewardIds = findRewardRuleByTopic(topicId)?.parts.map(({ id }) => id);
    return readWorkshopRewardLedger().parts.filter(({ id }) =>
      rewardIds?.includes(id),
    );
  }, [topicId]);

  useEffect(() => {
    if (!parts.length) return;
    const { source, dispose } = createWorkshopRewardScene(parts);
    const clear = model.show({
      source,
      pickables: [],
      onPick: () => {},
      attachPointer: () => () => {},
      yaw: 0,
    });
    return () => {
      clear();
      dispose();
    };
  }, [model, parts]);

  return (
    <WorkshopWorkbench
      label="작품 전시장"
      title={title}
      onClose={onClose}
      visual={
        <div
          className="sr-only"
          role="img"
          aria-label={`작업대에 빛나는 박스 ${parts.length}개`}
          data-testid="workshop-reward-display"
          data-reward-ids={parts.map(({ id }) => id).join(" ")}
        />
      }
    >
      <div data-testid="workshop-reward-notice">
        <h2>박스 {parts.length}개 획득</h2>
        <p>모은 박스는 작품 전시장에서 꾸미고 조립할 수 있어요.</p>
      </div>
      <button type="button" className="workbench-primary" onClick={onClose}>
        작업대에서 나오기
      </button>
    </WorkshopWorkbench>
  );
}
