// prettier-ignore
import { useEffect, useMemo, useState } from "react";
// prettier-ignore
import type { LessonProps } from "./TopicPlayer";
// prettier-ignore
import { renderLessonVisual } from "./lessonVisual";
// prettier-ignore
import { findTopic } from "./topics";
// prettier-ignore
import { getSolidTopology, type BoxTopology, type FaceId as SolidFaceId } from "../geometry/solid";
// prettier-ignore
import { baseFaceRelations, type FaceRelationResult, type SolidTopology } from "../geometry/faceRelations";
// prettier-ignore
import { buildSolidScene } from "../scene/solidScene";
// prettier-ignore
import { Viewport } from "../scene/Viewport";
// prettier-ignore
import { useStudyDisplay } from "../scene/useStudyDisplay";

// prettier-ignore
export type FacePickCategory = "opposite" | "side" | "parallel" | "perpendicular";
// prettier-ignore
export type FacePickMode = "base" | FacePickCategory;
// prettier-ignore
export type FaceStepId = "faces-base" | "faces-find" | "faces-relations" | "faces-select";

// prettier-ignore
export const FACE_CATEGORY_LABELS: Record<FacePickCategory, string> = { opposite: "다른 밑면", side: "옆면", parallel: "평행인 면", perpendicular: "수직인 면" };
// prettier-ignore
export const FACES_WORKSHOP_STEP_LABELS: Readonly<Record<FaceStepId, string>> = { "faces-base": "밑면 설명", "faces-find": "밑면쌍 고르기", "faces-relations": "옆면 설명", "faces-select": "옆면 고르기" };

// prettier-ignore
type BoxKind = "cube" | "cuboid";
// prettier-ignore
type Stage = "base-explain" | "base-select" | "side-explain" | "side-select";
// prettier-ignore
type StageCopy = { title: string; instruction: string };
// prettier-ignore
type PromptProps = { baseLabel: string; categories: readonly FacePickCategory[]; mode: FacePickMode; selection: Readonly<Record<FacePickCategory, readonly string[]>>; onMode: (mode: FacePickMode) => void; toolTarget?: HTMLElement | null };

const EXAMPLE_BASE_ID: SolidFaceId = "fTop";
// prettier-ignore
const EXAMPLE_PAIR_IDS: readonly SolidFaceId[] = ["fTop", "fBottom"];
// prettier-ignore
const FACE_LABELS: Record<SolidFaceId, string> = { fBack: "뒷면", fFront: "앞면", fBottom: "아랫면", fTop: "윗면", fLeft: "왼쪽 면", fRight: "오른쪽 면" };
const FACES_QUIZZES = findTopic("FACES")?.quizzes ?? [];
// prettier-ignore
const STAGE_COPY: Readonly<Record<Stage, StageCopy>> = {
  "base-explain": { title: "밑면", instruction: "마주 보는 두 면은 평행합니다. 윗면과 아랫면처럼 반대쪽에 있는 두 면이 밑면쌍이에요." },
  "base-select": { title: "밑면쌍 고르기", instruction: "마주 보는 평행한 두 면을 도형에서 직접 누르세요." },
  "side-explain": { title: "옆면", instruction: "윗면과 아랫면을 밑면쌍으로 볼 때, 두 밑면과 모서리를 공유하는 나머지 네 면이 옆면이에요." },
  "side-select": { title: "옆면 고르기", instruction: "윗면과 아랫면을 밑면쌍으로 생각하고 옆면 네 개를 직접 누르세요." },
};

// prettier-ignore
function resolveQuiz(quizId: string | undefined, stepId: string) { return FACES_QUIZZES.find((quiz) => quiz.id === quizId) ?? FACES_QUIZZES.find((quiz) => quiz.stepId === stepId) ?? null; }
// prettier-ignore
function stageOf(stepId: string, quiz: { kind: string } | null): Stage { if (stepId === "faces-find" || quiz?.kind === "base-face") return "base-select"; if (stepId === "faces-select" || quiz?.kind === "face-relation") return "side-select"; if (stepId === "faces-relations") return "side-explain"; return "base-explain"; }
// prettier-ignore
function toRelationTopology(topology: BoxTopology): SolidTopology {
  const faces = topology.faces.map((face) => {
    const opposite = topology.faces.find((candidate) => face.vertexIds.every((vertexId) => !candidate.vertexIds.includes(vertexId)));
    const oppositeId = opposite?.id ?? "";
    return { id: face.id, oppositeId, sideIds: topology.faces.filter((candidate) => candidate.id !== face.id && candidate.id !== oppositeId).map((candidate) => candidate.id) };
  });
  return { faces };
}
// prettier-ignore
function toggle(selected: readonly string[], id: string): readonly string[] { return selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]; }
// prettier-ignore
function labelOf(id: string): string { return FACE_LABELS[id as SolidFaceId] ?? "선택한 면"; }

export function FacesWorkshopPrompt({
  baseLabel,
  categories,
  mode,
  selection,
  onMode,
  toolTarget,
}: PromptProps) {
  const first = categories[0];
  // prettier-ignore
  return (
    <>
      <p>{mode === "base" ? "도형을 돌려 보고 기준으로 삼을 면을 직접 누르세요." : "주황색 " + baseLabel + "을 기준으로 " + FACE_CATEGORY_LABELS[mode] + " " + (mode === first ? "한 개" : "네 개") + "를 도형에서 직접 누르세요."}</p>
      {renderLessonVisual(<div className="workbench-row" role="group" aria-label="고를 면의 종류">
        <button type="button" data-face-pick-mode="base" aria-pressed={mode === "base"} onClick={() => onMode("base")}>기준 면</button>
        {categories.map((category) => <button type="button" data-face-pick-mode={category} key={category} aria-pressed={mode === category} onClick={() => onMode(category)}>{FACE_CATEGORY_LABELS[category]} {selection[category].length}/{category === first ? 1 : 4}</button>)}
      </div>, toolTarget)}
    </>
  );
}

// prettier-ignore
export function FacesWorkshopLesson({ stepId, quizId, onSubmit, visualTarget, toolTarget, studyDisplay, onPracticeComplete }: LessonProps) {
  const quiz = resolveQuiz(quizId, stepId);
  const stage = stageOf(stepId, quiz);
  const isSelect = stage === "base-select" || stage === "side-select";
  const required = stage === "base-select" ? 2 : 4;
  const [solidKind, setSolidKind] = useState<BoxKind>("cuboid");
  const [selected, setSelected] = useState<readonly string[]>([]);
  // prettier-ignore
  const topology = useMemo(() => getSolidTopology(solidKind === "cube" ? "solid-cube" : "solid-cuboid"), [solidKind]);
  // prettier-ignore
  const relationTopology = useMemo(() => topology.ok ? toRelationTopology(topology.value) : null, [topology]);
  // prettier-ignore
  const relation = useMemo<FaceRelationResult>(() => relationTopology ? baseFaceRelations(relationTopology, EXAMPLE_BASE_ID) : { ok: false, code: "INVALID_TOPOLOGY" }, [relationTopology]);
  const sides = relation.ok ? relation.relations.sides : [];
  // prettier-ignore
  const faceIds = topology.ok ? topology.value.faces.map((face) => face.id) : [];
  const quizUnavailable = Boolean(quizId && !quiz);
  // prettier-ignore
  function oppositeOf(id: string): string { return relationTopology?.faces.find((face) => face.id === id)?.oppositeId ?? ""; }
  // prettier-ignore
  // prettier-ignore
  const scene = useMemo(() => topology.ok ? buildSolidScene(topology.value, { visibleParts: ["face", "edge"], opaqueFaces: !studyDisplay, highlightedIds: studyDisplay ? [] : stage === "base-explain" ? EXAMPLE_PAIR_IDS : stage === "side-explain" ? [...EXAMPLE_PAIR_IDS, ...sides] : stage === "side-select" ? [...EXAMPLE_PAIR_IDS, ...selected] : selected }) : null, [topology, studyDisplay, stage, sides, studyDisplay ? null : selected]);
  // prettier-ignore
  const facePickables = useMemo(() => scene?.pickables.filter((part) => Object.hasOwn(FACE_LABELS, part.userData.pickId)) ?? [], [scene]);
  // prettier-ignore
  function grade(values: readonly string[]): void {
    if (!quiz || !relation.ok) return;
    const pairOk = values.length === 2 && new Set(values).size === 2 && oppositeOf(values[0]) === values[1];
    const sidesOk = values.length === 4 && sides.every((id) => values.includes(id)) && values.every((id) => sides.includes(id));
    const correct = stage === "base-select" ? pairOk : sidesOk;
    const target = stage === "base-select" ? (values.length ? [values[0], oppositeOf(values[0])] : []) : [...sides];
    const missing = target.filter((id) => !values.includes(id));
    const extra = values.filter((id) => !target.includes(id));
    const reasonCode = correct ? "CORRECT" : missing.length && extra.length ? "MISSING_AND_WRONG_FACES" : missing.length ? "MISSING_FACES" : "WRONG_FACES";
    const reason = correct ? (stage === "base-select" ? "마주 보는 평행한 밑면쌍을 찾았습니다." : "두 밑면과 모서리를 공유하는 옆면 네 개를 찾았습니다.") : stage === "base-select" ? "마주 보는 평행한 두 면을 다시 골라 주세요." : "윗면과 아랫면은 옆면이 아닙니다. 두 밑면과 모서리를 공유하는 네 면을 고르세요.";
    const hint = correct ? "" : stage === "base-select" ? "한 면을 고른 뒤 그 면과 모서리를 하나도 공유하지 않는 면을 찾으세요." : "윗면과 아랫면을 제외하고 네 면을 모두 누르세요.";
    onSubmit({ quizId: quiz.id, correct, reason, reasonCode, hint, solidKind, stepId, stage, selected: [...values], expected: target, missing, extra });
  }
  // prettier-ignore
  function handlePick(id: string | null): void { if (!id || !Object.hasOwn(FACE_LABELS, id) || !isSelect) return; const next = toggle(selected, id); setSelected(next); if (studyDisplay && next.length === required) grade(next); }
  // prettier-ignore
  useStudyDisplay(studyDisplay, scene?.scene ?? null, facePickables, { scale: 1.05, onPick: handlePick });
  // prettier-ignore
  useEffect(() => {
    if (!studyDisplay) return;
    const colors: Record<string, number> = {};
    if (stage === "base-explain" || stage === "side-explain" || stage === "side-select") for (const id of EXAMPLE_PAIR_IDS) colors[id] = 0xff7438;
    if (stage === "side-explain") for (const id of sides) colors[id] = 0x37a981;
    for (const id of selected) colors[id] = 0x2584df;
    studyDisplay.highlight(facePickables, Object.keys(colors), colors);
  }, [facePickables, selected, sides, stage, studyDisplay]);
  const copy = STAGE_COPY[stage];
  // prettier-ignore
  const panel = <div className="workbench-row" role="group" aria-label="면 성질 진행"><span data-testid="faces-stage-label" data-stage={stage}>{copy.title}</span>{isSelect ? <span data-testid="faces-selection-count">{selected.length}/{required}</span> : null}{!isSelect && onPracticeComplete ? <button type="button" data-testid="faces-practice-next" onClick={onPracticeComplete}>다음 단계</button> : null}</div>;
  // prettier-ignore
  if (studyDisplay) return <section data-testid="faces-lesson" aria-label="면의 성질 공방" data-stage={stage}><p data-testid="faces-explain">{copy.instruction}</p>{renderLessonVisual(panel, toolTarget)}</section>;
  // prettier-ignore
  return (
    <section data-testid="faces-lesson" aria-label="면의 성질 공방" data-stage={stage}>
      {!visualTarget ? <h3>{copy.title}</h3> : null}
      <p data-testid="faces-explain">{copy.instruction}</p>
      {renderLessonVisual(<div data-testid="faces-viewport"><Viewport sceneId={"faces-" + solidKind} scene={scene?.scene ?? null} camera={{ position: [3.5, 2.5, 4.5], target: [0, 0, 0] }} pickables={scene?.pickables} onPick={handlePick} ariaLabelKo="면을 고르고 도형을 돌려 보세요" /></div>, visualTarget)}
      {renderLessonVisual(<fieldset data-testid="faces-solid-kind"><legend>도형</legend>{(["cuboid", "cube"] as const).map((kind) => <button key={kind} type="button" aria-pressed={solidKind === kind} data-testid={"solid-kind-" + kind} onClick={() => { setSolidKind(kind); setSelected([]); }}>{kind === "cube" ? "정육면체" : "직육면체"}</button>)}</fieldset>, toolTarget)}
      {quizUnavailable ? <p role="alert" data-testid="faces-quiz-catalog-error">주제 문제 정보를 찾을 수 없습니다.</p> : null}
      {!relation.ok ? <p role="alert" data-testid="faces-relation-error" data-code={relation.code}>기준 면을 다시 골라 주세요.</p> : null}
      {quiz && relation.ok && isSelect ? (
        <div data-testid="faces-quiz">
          <h4>{copy.title}</h4>
          <p data-testid="faces-question">{stage === "base-select" ? "마주 보는 평행한 두 면을 고르세요." : "윗면과 아랫면을 밑면쌍으로 할 때 옆면 네 개를 고르세요."}</p>
          <p data-testid="faces-selection-count">{selected.length}/{required}개를 선택했습니다.</p>
          <fieldset data-testid={"faces-category-" + (stage === "base-select" ? "opposite" : "side")} data-face-category={stage === "base-select" ? "opposite" : "side"}>
            <legend>{stage === "base-select" ? "다른 밑면" : "옆면"}</legend>
            {faceIds.map((id) => <button key={id} type="button" aria-pressed={selected.includes(id)} aria-label={copy.title + " " + labelOf(id)} data-testid={(stage === "base-select" ? "opposite" : "side") + "-face-option-" + id} data-face-id={id} onClick={() => handlePick(id)}>{labelOf(id)}</button>)}
          </fieldset>
          <button type="button" data-testid="faces-submit" onClick={() => grade(selected)}>제출하기</button>
        </div>
      ) : null}
      {!isSelect && onPracticeComplete ? <button type="button" data-testid="faces-practice-next" onClick={onPracticeComplete}>다음 단계</button> : null}
    </section>
  );
}

export default FacesWorkshopLesson;
