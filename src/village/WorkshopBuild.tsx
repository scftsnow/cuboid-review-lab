import { useEffect, useState } from "react";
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
import { useWorkshopPartEditor } from "./useWorkshopPartEditor";
import type { VillageWorld } from "./villageScene";

const axes = [
  { id: "width", label: "가로" },
  { id: "depth", label: "세로" },
  { id: "height", label: "높이" },
] as const;
const kindName = { cube: "정육면체", cuboid: "직육면체" } as const;
const gesture = {
  rotate: "도형을 잡고 밀어 돌려 보세요.",
  draw: "도형 면을 잡고 선을 그어 보세요.",
  fill: "도형 면을 눌러 색을 칠해 보세요.",
} as const;

type Stored = { parts: WorkshopPart[]; message: string; success: boolean };

function counts(parts: WorkshopPart[]) {
  const cube = parts.filter(
    (part) => kindOf(part.dimensions) === "cube",
  ).length;
  return { cube, cuboid: parts.length - cube };
}

function loadStored(): Stored {
  try {
    return { parts: readWorkshopParts(), message: "", success: false };
  } catch {
    return {
      parts: [],
      message: "저장한 부품을 불러오지 못했어요.",
      success: false,
    };
  }
}

export function WorkshopBuild({
  model,
  onClose,
  onPrevious,
  mode = "build",
}: {
  model: VillageWorld["model"];
  onClose: () => void;
  onPrevious: () => void;
  mode?: "build" | "edit";
}) {
  const [lengths, setLengths] = useState<BoxDimensions>({
    width: 3,
    height: 3,
    depth: 3,
  });
  const { faces, replaceFaces, toolbar } = useWorkshopPartEditor(
    model,
    lengths,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stored, setStored] = useState<Stored>(loadStored);
  const [celebrated, setCelebrated] = useState(false);
  const kind = kindOf(lengths);
  const { cube: cubeCount, cuboid: cuboidCount } = counts(stored.parts);
  const savedForKind = stored.parts.find(
    (part) => kindOf(part.dimensions) === kind,
  );
  const hasSavedParts = stored.parts.length > 0;

  useEffect(() => {
    replaceFaces(savedForKind?.faces ?? {});
    setSelectedId(savedForKind?.id ?? null);
  }, [kind, savedForKind]);

  function openPart(part: WorkshopPart): void {
    setLengths({ ...part.dimensions });
    replaceFaces({ ...(part.faces ?? {}) });
    setSelectedId(part.id);
  }

  function save(): void {
    const wasComplete = cubeCount > 0 && cuboidCount > 0;
    try {
      const parts = createWorkshopPart(lengths, faces);
      const next = counts(parts);
      setStored({
        parts,
        success: true,
        message: `${kindName[kind]} 부품을 ${savedForKind ? "수정했어요" : "저장했어요"}. 정육면체 ${next.cube}개 · 직육면체 ${next.cuboid}개`,
      });
      if (!wasComplete && next.cube > 0 && next.cuboid > 0) {
        setCelebrated(true);
      }
    } catch {
      setStored((current) => ({
        ...current,
        success: false,
        message:
          "부품을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.",
      }));
    }
  }

  return (
    <>
      <span className="workbench-gesture">{gesture[toolbar.mode]}</span>
      <aside
        className="workbench-panel"
        aria-label={
          mode === "edit" ? "저장한 도형 부품 편집" : "도형 부품 만들기"
        }
      >
        <header>
          <p>직육면체와 정육면체</p>
          <button type="button" aria-label="작업대 닫기" onClick={onClose}>
            ×
          </button>
        </header>
        <h2>{mode === "edit" ? "저장한 부품 편집" : "도형 부품 만들기"}</h2>
        <p>가로, 세로, 높이를 정하고 여섯 면을 색칠하거나 그려 보세요.</p>
        {hasSavedParts ? (
          <div className="workbench-stock">
            <p>저장한 부품 열기</p>
            {stored.parts.map((part) => {
              const { width, height, depth } = part.dimensions;
              return (
                <button
                  key={part.id}
                  type="button"
                  aria-pressed={selectedId === part.id}
                  onClick={() => openPart(part)}
                >
                  {kindName[kindOf(part.dimensions)]} {width}×{height}×{depth}
                </button>
              );
            })}
          </div>
        ) : null}
        <div className="workbench-dimensions">
          {axes.map(({ id, label }) => (
            <div
              className="workbench-dimension"
              key={id}
              role="group"
              aria-label={label}
            >
              <span>{label}</span>
              <button
                type="button"
                aria-label={`${label} 줄이기`}
                disabled={lengths[id] <= MIN_LENGTH}
                onClick={() =>
                  setLengths((current) => ({
                    ...current,
                    [id]: current[id] - 1,
                  }))
                }
              >
                −
              </button>
              <output>{lengths[id]}</output>
              <button
                type="button"
                aria-label={`${label} 늘리기`}
                disabled={lengths[id] >= MAX_LENGTH}
                onClick={() =>
                  setLengths((current) => ({
                    ...current,
                    [id]: current[id] + 1,
                  }))
                }
              >
                +
              </button>
            </div>
          ))}
        </div>
        <p>
          현재 도형 <strong>{kindName[kind]}</strong>
        </p>
        <WorkshopFaceEditor {...toolbar} />
        <button type="button" className="workbench-primary" onClick={save}>
          {savedForKind ? "수정 저장" : "저장"}
        </button>
        <div className="workbench-stock">
          <p>
            저장한 부품{" "}
            <strong>
              정육면체 {cubeCount}개 · 직육면체 {cuboidCount}개
            </strong>
          </p>
          {stored.message ? (
            <p
              role="status"
              aria-live="polite"
              data-outcome={stored.success ? "correct" : undefined}
            >
              {stored.message}
            </p>
          ) : null}
          {celebrated && cubeCount > 0 && cuboidCount > 0 ? (
            <div data-celebration="complete">
              <p>
                <strong>첫 학습 완료</strong>
              </p>
              <button type="button" onClick={onClose}>
                공방으로 돌아가기
              </button>
            </div>
          ) : null}
        </div>
        <div className="workbench-navigation">
          <button type="button" onClick={onPrevious}>
            {mode === "edit" ? "편집에서 돌아가기" : "이전 단계"}
          </button>
        </div>
      </aside>
    </>
  );
}
