import { useEffect, useState } from "react";
import {
  BoxGeometry,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Scene,
} from "three";
import {
  createWorkshopPart,
  kindOf,
  MAX_LENGTH,
  MIN_LENGTH,
  readWorkshopParts,
  type BoxDimensions,
  type WorkshopPart,
} from "../progress/workshopParts";
import type { VillageWorld } from "./villageScene";

const axes = [
  { id: "width", label: "가로" },
  { id: "depth", label: "세로" },
  { id: "height", label: "높이" },
] as const;
const kindName = { cube: "정육면체", cuboid: "직육면체" } as const;

export function WorkshopBuild({
  model,
  onClose,
  onPrevious,
}: {
  model: VillageWorld["model"];
  onClose: () => void;
  onPrevious: () => void;
}) {
  const [lengths, setLengths] = useState<BoxDimensions>({
    width: 3,
    height: 3,
    depth: 3,
  });
  const [stored, setStored] = useState(
    (): { parts: WorkshopPart[]; message: string } => {
      try {
        return { parts: readWorkshopParts(), message: "" };
      } catch {
        return { parts: [], message: "저장한 부품을 불러오지 못했어요." };
      }
    },
  );
  const kind = kindOf(lengths);
  const cubeCount = stored.parts.filter(
    (part) => kindOf(part.dimensions) === "cube",
  ).length;
  const cuboidCount = stored.parts.length - cubeCount;
  const alreadySaved = kind === "cube" ? cubeCount > 0 : cuboidCount > 0;
  const { width, height, depth } = lengths;

  useEffect(() => {
    const source = new Scene();
    const geometry = new BoxGeometry(width * 0.3, height * 0.3, depth * 0.3);
    const fill = new MeshBasicMaterial({ color: 0x65aa9b });
    const edgeGeometry = new EdgesGeometry(geometry);
    const edgeMaterial = new LineBasicMaterial({ color: 0x173d3a });
    const block = new Mesh(geometry, fill);
    block.add(new LineSegments(edgeGeometry, edgeMaterial));
    source.add(block);
    const remove = model.show({
      source,
      pickables: [],
      onPick: () => undefined,
    });
    return () => {
      remove();
      geometry.dispose();
      fill.dispose();
      edgeGeometry.dispose();
      edgeMaterial.dispose();
    };
  }, [model, width, height, depth]);

  function save() {
    try {
      const parts = createWorkshopPart(lengths);
      setStored({ parts, message: `${kindName[kind]} 부품을 만들었어요.` });
    } catch {
      setStored((current) => ({
        ...current,
        message:
          "부품을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.",
      }));
    }
  }

  return (
    <>
      <span className="workbench-gesture">도형을 밀어서 돌리기</span>
      <aside className="workbench-panel" aria-label="도형 부품 만들기">
        <header>
          <p>직육면체와 정육면체</p>
          <button type="button" aria-label="작업대 닫기" onClick={onClose}>
            ×
          </button>
        </header>
        <h2>도형 부품 만들기</h2>
        <p>
          가로, 세로, 높이를 정해 정육면체와 직육면체를 하나씩 만들어 보세요.
        </p>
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
        <button
          type="button"
          className="workbench-primary"
          disabled={alreadySaved}
          onClick={save}
        >
          부품 만들기
        </button>
        <div className="workbench-stock">
          <p>
            저장한 부품{" "}
            <strong>
              정육면체 {cubeCount}개 · 직육면체 {cuboidCount}개
            </strong>
          </p>
          {stored.message ? <p role="status">{stored.message}</p> : null}
          {cubeCount > 0 && cuboidCount > 0 ? (
            <>
              <p>
                <strong>첫 학습 완료</strong>
              </p>
              <button type="button" onClick={onClose}>
                공방으로 돌아가기
              </button>
            </>
          ) : null}
        </div>
        <div className="workbench-navigation">
          <button type="button" onClick={onPrevious}>
            이전 단계
          </button>
        </div>
      </aside>
    </>
  );
}
