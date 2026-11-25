import { useEffect, useRef, useState } from "react";
import type {
  SolidLessonPartKind,
  SolidLessonViewProps,
} from "../lesson/SolidLessonView";
import type { VillageWorld } from "./villageScene";

const partLabels = { face: "면", edge: "모서리", vertex: "꼭짓점" } as const;
const kindList = Object.keys(partLabels) as SolidLessonPartKind[];
const answers = ["정육면체", "직육면체", "그 외"];

export function WorkshopSolidView({
  model,
  step,
  examples,
  exampleId,
  scene,
  pickables,
  parts,
  answer,
  selectedIds,
  onExample,
  onAnswer,
  onPick,
  onClassify,
  onCount,
}: SolidLessonViewProps & { model: VillageWorld["model"] }) {
  const [kind, setKind] = useState<SolidLessonPartKind>("face");
  const pick = useRef(onPick);
  const selected = new Set(selectedIds);
  const pickEnabled = step === "parts" || step === "count";
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);
  const visiblePicks = useRef(parts[kind]);
  useEffect(() => {
    visiblePicks.current = parts[kind];
  }, [parts, kind]);
  useEffect(
    () =>
      model.show({
        source: scene,
        pickables,
        onPick: (id) => {
          if (pickEnabled && id && visiblePicks.current.includes(id))
            pick.current(id);
        },
      }),
    [model, scene, pickables, pickEnabled],
  );
  useEffect(
    () => model.highlight(pickables, selectedIds),
    [model, pickables, selectedIds],
  );

  const observe = step === "definition";
  const samples = observe
    ? examples.filter((item) => item.kind === "cube" || item.kind === "cuboid")
    : examples;

  return (
    <div className="workbench-controls">
      {observe ? (
        <p>
          직육면체는 직사각형 여섯 면으로 둘러싸인 입체도형입니다. 여섯 면이
          모두 크기가 같은 정사각형이면 정육면체입니다.
        </p>
      ) : null}
      {step === "classify" ? (
        <p>작업대의 도형을 돌려 보고 이름을 골라요.</p>
      ) : null}
      {observe || step === "classify" ? (
        <div className="workbench-row" role="group" aria-label="도형 바꾸기">
          {samples.map((sample, index) => (
            <button
              key={sample.id}
              type="button"
              aria-pressed={sample.id === exampleId}
              onClick={() => onExample(sample.id)}
            >
              {observe ? sample.nameKo : `도형 ${index + 1}`}
            </button>
          ))}
        </div>
      ) : null}
      {step === "classify" ? (
        <>
          <div className="workbench-row" role="group" aria-label="정답 고르기">
            {answers.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={name === answer}
                onClick={() => onAnswer(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="workbench-primary"
            disabled={!answer}
            onClick={onClassify}
          >
            분류 제출
          </button>
        </>
      ) : null}
      {pickEnabled ? (
        <>
          <p>
            {step === "parts"
              ? "면은 도형의 겉면, 모서리는 두 면이 만나는 선, 꼭짓점은 모서리가 만나는 점이에요."
              : "도형을 돌리고 각 구성 요소를 한 번씩 찾아 세어 보세요."}
          </p>
          <div
            className="workbench-row"
            role="group"
            aria-label="구성 요소 고르기"
          >
            {kindList.map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={id === kind}
                onClick={() => setKind(id)}
              >
                {partLabels[id]}{" "}
                {parts[id].filter((part) => selected.has(part)).length}
              </button>
            ))}
          </div>
          <div
            className="workbench-part-grid"
            role="group"
            aria-label={`${partLabels[kind]} 선택`}
          >
            {parts[kind].map((id, index) => (
              <button
                key={id}
                type="button"
                aria-label={`${partLabels[kind]} ${index + 1}`}
                aria-pressed={selected.has(id)}
                onClick={() => onPick(id)}
              >
                {index + 1}
              </button>
            ))}
          </div>
          {step === "count" ? (
            <button
              type="button"
              className="workbench-primary"
              disabled={!selectedIds.length}
              onClick={onCount}
            >
              세기 제출
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
