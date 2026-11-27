import { WorkshopWorkbench } from "./WorkshopWorkbench";

export function WorkshopRewardNotice({
  title,
  count,
  onClose,
}: {
  title: string;
  count: number;
  onClose: () => void;
}) {
  return (
    <WorkshopWorkbench label="공방 완료" title={title} onClose={onClose}>
      <div data-testid="workshop-reward-notice" data-celebration="complete">
        <h2>박스 {count}개 획득</h2>
        <p>모은 박스는 명예의 전당에서 꾸미고 조립할 수 있어요.</p>
      </div>
      <button type="button" className="workbench-primary" onClick={onClose}>
        작업대에서 나오기
      </button>
    </WorkshopWorkbench>
  );
}
