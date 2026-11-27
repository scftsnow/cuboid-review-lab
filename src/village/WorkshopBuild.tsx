import { useEffect, useState } from "react";
import {
  readWorkshopRewardLedger,
  updateWorkshopRewardPart,
} from "../progress/workshopRewardInventory";
import {
  createWorkshopPart,
  kindOf,
  MAX_LENGTH,
  MIN_LENGTH,
  readWorkshopParts,
  type BoxDimensions,
  type WorkshopPart,
} from "../progress/workshopParts";
import { WorkshopFaceEditor } from "./WorkshopFaceEditor";
import { WorkshopWorkbench } from "./WorkshopWorkbench";
import { useWorkshopPartEditor } from "./useWorkshopPartEditor";
import type { VillageWorld } from "./villageScene";

const axes = [
  { id: "width", label: "가로" },
  { id: "depth", label: "세로" },
  { id: "height", label: "높이" },
] as const;
const kindName = { cube: "정육면체", cuboid: "직육면체" } as const;
const defaultDimensions = { width: 3, height: 3, depth: 3 };
const gesture = {
  rotate: "도형을 잡고 밀어 돌려 보세요.",
  draw: "도형 면을 잡고 선을 그어 보세요.",
  fill: "도형 면을 눌러 색을 칠해 보세요.",
} as const;

// prettier-ignore
type Stock = { rewards: WorkshopPart[]; rewardCount: number; legacy: WorkshopPart[]; message: string; success: boolean };
function counts(parts: WorkshopPart[]) {
  const cube = parts.filter(
    (part) => kindOf(part.dimensions) === "cube",
  ).length;
  return { cube, cuboid: parts.length - cube };
}

function loadStock(): Stock {
  try {
    const ledger = readWorkshopRewardLedger();
    return {
      rewards: [...ledger.parts],
      rewardCount: ledger.count,
      legacy: readWorkshopParts().filter(
        (part) => !ledger.rewardIds.includes(part.id),
      ),
      message: ledger.count === 0 ? "아직 획득한 보상 부품이 없어요." : "",
      success: false,
    };
  } catch {
    return {
      rewards: [],
      rewardCount: 0,
      legacy: [],
      message: "보상 원장 또는 저장한 부품을 불러오지 못했어요.",
      success: false,
    };
  }
}

export function WorkshopBuild({
  model,
  onClose,
  onPrevious,
  mode = "build",
  initialReward,
}: {
  model: VillageWorld["model"];
  onClose: () => void;
  onPrevious: () => void;
  mode?: "build" | "edit";
  initialReward?: WorkshopPart;
}) {
  const [lengths, setLengths] = useState<BoxDimensions>(
    initialReward?.dimensions ?? defaultDimensions,
  );
  const { faces, replaceFaces, toolbar } = useWorkshopPartEditor(
    model,
    lengths,
    initialReward?.faces,
  );
  const [selectedId, setSelectedId] = useState(initialReward?.id ?? null);
  const [stock, setStock] = useState<Stock>(loadStock);
  const [celebrated, setCelebrated] = useState(false);
  const kind = kindOf(lengths);
  const { cube: cubeCount, cuboid: cuboidCount } = counts(stock.legacy);
  const availableParts =
    mode === "build" ? stock.legacy : [...stock.rewards, ...stock.legacy];
  const savedForKind = availableParts.find(
    (part) => kindOf(part.dimensions) === kind,
  );
  const selectedReward = stock.rewards.find((part) => part.id === selectedId);

  useEffect(() => {
    if (selectedReward !== undefined) return;
    replaceFaces(savedForKind?.faces ?? {});
    setSelectedId(savedForKind?.id ?? null);
  }, [kind, savedForKind, selectedReward]);

  function openPart(part: WorkshopPart): void {
    setLengths({ ...part.dimensions });
    replaceFaces({ ...(part.faces ?? {}) });
    setSelectedId(part.id);
  }

  function partButtons(parts: WorkshopPart[], reward: boolean) {
    return parts.map((part, index) => (
      <button
        key={part.id}
        type="button"
        data-reward-id={reward ? part.id : undefined}
        aria-pressed={selectedId === part.id}
        onClick={() => openPart(part)}
      >
        {kindName[kindOf(part.dimensions)]} {part.dimensions.width}×
        {part.dimensions.height}×{part.dimensions.depth}
        {reward ? ` · 보상 ${index + 1}` : null}
      </button>
    ));
  }

  function saveReward(reward: WorkshopPart): void {
    const result = updateWorkshopRewardPart({
      id: reward.id,
      dimensions: lengths,
      faces,
    });
    if (!result.ok) {
      setStock((current) => ({
        ...current,
        success: false,
        message: "보상 부품을 저장하지 못했어요. 다시 시도해 주세요.",
      }));
      return;
    }
    setStock({
      ...loadStock(),
      success: true,
      message:
        result.status === "success-empty"
          ? "변경된 내용이 없어요."
          : "선택한 보상 부품을 수정했어요.",
    });
  }

  function save(): void {
    if (selectedReward !== undefined) {
      saveReward(selectedReward);
      return;
    }
    const wasComplete = cubeCount > 0 && cuboidCount > 0;
    try {
      const parts = createWorkshopPart(lengths, faces);
      const next = counts(parts);
      setStock((current) => ({
        ...current,
        legacy: parts,
        success: true,
        message: `${kindName[kind]} 부품을 ${savedForKind ? "수정했어요" : "저장했어요"}. 정육면체 ${next.cube}개 · 직육면체 ${next.cuboid}개`,
      }));
      if (!wasComplete && next.cube > 0 && next.cuboid > 0) {
        setCelebrated(true);
      }
    } catch {
      setStock((current) => ({
        ...current,
        success: false,
        message:
          "부품을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.",
      }));
    }
  }

  return (
    <WorkshopWorkbench
      label={mode === "edit" ? "저장한 도형 부품 편집" : "도형 부품 만들기"}
      title="직육면체와 정육면체"
      onClose={onClose}
      visual={
        <span className="workbench-gesture">{gesture[toolbar.mode]}</span>
      }
    >
      <h2>
        {initialReward
          ? "받은 파츠 꾸미기"
          : mode === "edit"
            ? "저장한 부품 편집"
            : "도형 부품 만들기"}
      </h2>
      <p>가로, 세로, 높이를 정하고 여섯 면을 색칠하거나 그려 보세요.</p>
      {stock.rewards.length > 0 ? (
        <div className="workbench-stock">
          <p>
            획득한 보상 부품 <strong>{stock.rewardCount}개</strong>
          </p>
          {partButtons(stock.rewards, true)}
        </div>
      ) : null}
      {stock.legacy.length > 0 ? (
        <div className="workbench-stock">
          <p>자유 제작 부품 열기</p>
          {partButtons(stock.legacy, false)}
        </div>
      ) : null}
      {/* prettier-ignore */}
      <div className="workbench-dimensions">
          {axes.map(({ id, label }) => (
            <div className="workbench-dimension" key={id} role="group">
              <span>{label}</span>
              <button type="button" aria-label={label + " 줄이기"} disabled={lengths[id] <= MIN_LENGTH} onClick={() => setLengths((current) => ({ ...current, [id]: current[id] - 1 }))}>−</button>
              <output>{lengths[id]}</output>
              <button type="button" aria-label={label + " 늘리기"} disabled={lengths[id] >= MAX_LENGTH} onClick={() => setLengths((current) => ({ ...current, [id]: current[id] + 1 }))}>+</button>
            </div>
          ))}
        </div>
      <p>
        현재 도형 <strong>{kindName[kind]}</strong>
      </p>
      <WorkshopFaceEditor {...toolbar} />
      <button type="button" className="workbench-primary" onClick={save}>
        {selectedReward || savedForKind ? "수정 저장" : "저장"}
      </button>
      <div className="workbench-stock">
        {/* prettier-ignore */}
        <p>자유 제작 부품 <strong>정육면체 {cubeCount}개 · 직육면체 {cuboidCount}개</strong></p>
        {stock.message ? (
          // prettier-ignore
          <p role="status" aria-live="polite" data-outcome={stock.success ? "correct" : undefined}>{stock.message}</p>
        ) : null}
        {celebrated && cubeCount > 0 && cuboidCount > 0 ? (
          <div data-celebration="complete">
            {/* prettier-ignore */}
            <p><strong>첫 학습 완료</strong></p>
            {/* prettier-ignore */}
            <button type="button" onClick={onClose}>공방으로 돌아가기</button>
          </div>
        ) : null}
      </div>
      <div className="workbench-navigation">
        <button type="button" onClick={onPrevious}>
          {mode === "edit" ? "편집에서 돌아가기" : "이전 단계"}
        </button>
      </div>
    </WorkshopWorkbench>
  );
}
