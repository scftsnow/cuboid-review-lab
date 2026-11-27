import { useEffect, useMemo, useState } from "react";
import {
  baseFaceRelations,
  type FaceRelationResult,
  type FaceRelations,
  type SolidTopology,
} from "../geometry/faceRelations";
import {
  getSolidTopology,
  type BoxTopology,
  type FaceId as SolidFaceId,
} from "../geometry/solid";
import { buildSolidScene } from "../scene/solidScene";
import { Viewport } from "../scene/Viewport";
import { renderLessonVisual } from "./lessonVisual";
import { useStudyDisplay } from "../scene/useStudyDisplay";
import { findTopic } from "./topics";
import type { LessonProps } from "./TopicPlayer";
import {
  FACE_CATEGORY_LABELS,
  FacesWorkshopPrompt,
  type FacePickCategory as FaceCategory,
  type FacePickMode,
} from "./FacesWorkshopPrompt";

type BoxKind = "cube" | "cuboid";
type Mode = "base" | "relation";
type Selections = Record<FaceCategory, readonly string[]>;

// prettier-ignore
const EMPTY_SELECTIONS: Selections = { opposite: [], side: [], parallel: [], perpendicular: [] };
// prettier-ignore
const FACE_LABELS: Record<SolidFaceId, string> = { fBack: "뒷면", fFront: "앞면", fBottom: "아랫면", fTop: "윗면", fLeft: "왼쪽 면", fRight: "오른쪽 면" };
// prettier-ignore
const CATEGORY_COUNTS: Record<FaceCategory, number> = { opposite: 1, side: 4, parallel: 1, perpendicular: 4 };
// prettier-ignore
const ACTIVE_CATEGORIES: Record<Mode, readonly FaceCategory[]> = { base: ["opposite", "side"], relation: ["parallel", "perpendicular"] };

const FACES_TOPIC = findTopic("FACES");
const FACES_QUIZZES = FACES_TOPIC?.quizzes ?? [];

// prettier-ignore
function resolveQuiz(quizId: string | undefined, stepId: string) {
  return FACES_QUIZZES.find((quiz) => quiz.id === quizId) ?? FACES_QUIZZES.find((quiz) => quiz.stepId === stepId) ?? null;
}

// prettier-ignore
function toRelationTopology(topology: BoxTopology): SolidTopology {
  const faces = topology.faces.map((face) => {
    const others = topology.faces.filter((candidate) => candidate.id !== face.id);
    const opposite = others.find((candidate) => face.vertexIds.every((vertexId) => !candidate.vertexIds.includes(vertexId)));
    const oppositeId = opposite?.id ?? "";
    const sideIds = others.filter((candidate) => candidate.id !== oppositeId).map((candidate) => candidate.id);
    return { id: face.id, oppositeId, sideIds };
  });
  return { faces };
}

// prettier-ignore
function expectedFor(relations: FaceRelations, category: FaceCategory): readonly string[] {
  if (category === "opposite") return [relations.opposite];
  if (category === "side") return [...relations.sides];
  if (category === "parallel") return [...relations.parallel];
  return [...relations.perpendicular];
}

function labelOf(id: string): string {
  return FACE_LABELS[id as SolidFaceId] ?? "선택한 면";
}

// prettier-ignore
function toggleSelection(current: Selections, category: FaceCategory, id: string): Selections {
  const values = current[category];
  if (CATEGORY_COUNTS[category] === 1) return { ...current, [category]: values[0] === id ? [] : [id] };
  return { ...current, [category]: values.includes(id) ? values.filter((faceId) => faceId !== id) : [...values, id] };
}

export default function FacesLesson({
  stepId,
  quizId,
  onSubmit,
  visualTarget,
  toolTarget,
  studyDisplay,
}: LessonProps) {
  const quiz = resolveQuiz(quizId, stepId);
  const mode: Mode =
    stepId === "faces-relations" || quiz?.kind === "face-relation"
      ? "relation"
      : "base";
  const quizUnavailable = Boolean(quizId && !quiz);
  const [solidKind, setSolidKind] = useState<BoxKind>("cuboid");
  const [baseFaceId, setBaseFaceId] = useState("fFront");
  const [selected, setSelected] = useState<Selections>(EMPTY_SELECTIONS);
  const [pickMode, setPickMode] = useState<FacePickMode>("base");

  // prettier-ignore
  const topology = useMemo(() => getSolidTopology(solidKind === "cube" ? "solid-cube" : "solid-cuboid"), [solidKind]);
  const faceIds: readonly SolidFaceId[] = topology.ok
    ? topology.value.faces.map((face) => face.id)
    : [];
  // prettier-ignore
  const relation: FaceRelationResult = topology.ok ? baseFaceRelations(toRelationTopology(topology.value), baseFaceId) : { ok: false, code: "INVALID_TOPOLOGY" };
  // prettier-ignore
  const standaloneHighlight = studyDisplay ? null : baseFaceId;
  // prettier-ignore
  const scene = useMemo(() => topology.ok ? buildSolidScene(topology.value, { visibleParts: ["face", "edge"], opaqueFaces: !studyDisplay, highlightedIds: standaloneHighlight ? [standaloneHighlight] : [] }) : null, [topology, standaloneHighlight, studyDisplay]);
  const activeCategories = ACTIVE_CATEGORIES[mode];
  const [first, second] = activeCategories;
  // prettier-ignore
  const questionTitle = mode === "base" ? "다른 밑면과 옆면 찾기" : "평행·수직인 면 찾기";

  // prettier-ignore
  function resetSelection() { setSelected(EMPTY_SELECTIONS); }
  // prettier-ignore
  function chooseSolid(kind: BoxKind) { setSolidKind(kind); resetSelection(); }
  // prettier-ignore
  function chooseBase(id: string) { setBaseFaceId(id); resetSelection(); }
  function handlePick(id: string | null) {
    if (!id || !Object.hasOwn(FACE_LABELS, id)) return;
    if (!studyDisplay || !quiz || pickMode === "base") {
      chooseBase(id);
      if (studyDisplay && quiz) setPickMode(first);
    } else if (id !== baseFaceId) selectAnswer(pickMode, id);
  }
  // prettier-ignore
  const facePickables = useMemo(() => scene?.pickables.filter((part) => Object.hasOwn(FACE_LABELS, part.userData.pickId)) ?? [], [scene]);
  useStudyDisplay(studyDisplay, scene?.scene ?? null, facePickables, {
    scale: 1.05,
    onPick: handlePick,
  });
  useEffect(() => {
    const colors: Record<string, number> = {};
    for (const id of selected[second]) colors[id] = 0x37a981;
    for (const id of selected[first]) colors[id] = 0x2584df;
    colors[baseFaceId] = 0xff7438;
    studyDisplay?.highlight(facePickables, Object.keys(colors), colors);
  }, [baseFaceId, facePickables, first, second, selected, studyDisplay]);

  // prettier-ignore
  function submitSelection(values: Selections): void {
    if (!relation.ok || !quiz) return;
    const grades = activeCategories.map((category) => {
      const wanted = expectedFor(relation.relations, category);
      const chosen = values[category];
      return { wanted, missing: wanted.filter((id) => !chosen.includes(id)), extra: chosen.filter((id) => !wanted.includes(id)) };
    });
    const missing = grades.flatMap((grade) => grade.missing);
    const extra = grades.flatMap((grade) => grade.extra);
    const expected = grades.flatMap((grade) => grade.wanted);
    const correct = missing.length === 0 && extra.length === 0;
    const reasonCode = correct ? "CORRECT" : missing.length > 0 && extra.length > 0 ? "MISSING_AND_WRONG_FACES" : missing.length > 0 ? "MISSING_FACES" : "WRONG_FACES";
    const reason = correct ? "기준 면에 맞는 면을 모두 찾았습니다." : "빠진 면 " + missing.length + "개, 잘못 선택한 면 " + extra.length + "개가 있습니다.";
    const hint = correct ? "" : mode === "base" ? "마주 보는 면 하나를 먼저 찾고, 나머지 네 면을 옆면으로 고르세요." : "마주 보는 면은 평행이고, 만나서 직각인 네 면은 수직입니다.";
    onSubmit({ quizId: quiz.id, correct, reason, reasonCode, hint, solidKind, baseFaceId, mode, categories: [...activeCategories], oppositeIds: [...values.opposite], sideIds: [...values.side], parallelIds: [...values.parallel], perpendicularIds: [...values.perpendicular], expected: [...expected], selected: activeCategories.flatMap((category) => values[category]), missing: [...missing], extra: [...extra] });
  }

  function selectAnswer(category: FaceCategory, id: string) {
    const next = toggleSelection(selected, category, id);
    setSelected(next);
    if (studyDisplay && category === first && next[first].length)
      setPickMode(second);
    if (
      studyDisplay &&
      activeCategories.every((key) => next[key].length >= CATEGORY_COUNTS[key])
    )
      submitSelection(next);
  }

  // prettier-ignore
  if (studyDisplay && quiz) return <section data-testid="faces-lesson" aria-label="면 관계 학습"><FacesWorkshopPrompt baseLabel={labelOf(baseFaceId)} categories={activeCategories} mode={pickMode} selection={selected} onMode={setPickMode} toolTarget={toolTarget} /></section>;

  // prettier-ignore
  return (
    <section data-testid="faces-lesson" aria-label="면 관계 학습">
      {!visualTarget ? <h3>면의 성질</h3> : null}
      <p>도형을 돌려 보고 기준 면을 골라 보세요. 선택한 면이 주황색으로 표시돼요.</p>
      {studyDisplay ? null : renderLessonVisual(<div data-testid="faces-viewport">
        <Viewport sceneId={"faces-" + solidKind} scene={scene?.scene ?? null} camera={{ position: [3.5, 2.5, 4.5], target: [0, 0, 0] }} pickables={scene?.pickables} onPick={handlePick} ariaLabelKo="면을 고르고 도형을 돌려 보세요" />
      </div>, visualTarget)}
      {renderLessonVisual(<><fieldset data-testid="faces-solid-kind">
        <legend>도형</legend>
        {(["cuboid", "cube"] as const).map((kind) => (
          <button key={kind} type="button" aria-pressed={solidKind === kind} data-testid={"solid-kind-" + kind} onClick={() => chooseSolid(kind)}>{kind === "cube" ? "정육면체" : "직육면체"}</button>
        ))}
      </fieldset>
      {!studyDisplay && <fieldset data-testid="faces-base-face">
        <legend>기준 면</legend>
        {faceIds.map((id) => (
          <button key={id} type="button" aria-pressed={baseFaceId === id} aria-label={"기준 면 " + FACE_LABELS[id]} data-testid={"base-face-" + id} onClick={() => chooseBase(id)}>{FACE_LABELS[id]}</button>
        ))}
      </fieldset>}</>, toolTarget)}
      {relation.ok && quiz ? (
        <p data-testid="faces-question">
          기준 면 {labelOf(baseFaceId)} · {questionTitle}.{" "}
          {mode === "base"
            ? "기준 면과 마주 보는 밑면 1개와 나머지 옆면 4개를 각각 선택하세요."
            : "기준 면과 평행인 면 1개와 수직인 면 4개를 선택하세요."}
        </p>
      ) : null}
      {!relation.ok ? <p role="alert" data-testid="faces-relation-error" data-code={relation.code}>기준 면을 다시 골라 주세요.</p> : null}
      {!quizId ? (
        <div data-testid="faces-explain">
          <p>{mode === "base"
            ? "상자에서 한 면을 밑면으로 정하면 마주 보는 면도 밑면이에요. 밑면과 모서리를 맞댄 네 면이 옆면이에요."
            : "기준 면과 마주 보는 면은 아무리 늘려도 만나지 않아서 평행이에요. 기준 면과 모서리를 맞댄 면은 직각으로 만나서 수직이에요."}</p>
        </div>
      ) : null}
      {quizUnavailable ? (
        <p role="alert" data-testid="faces-quiz-catalog-error">주제 문제 정보를 찾을 수 없습니다.</p>
      ) : null}
      {quiz && relation.ok ? (
        <div data-testid="faces-quiz">
          <h4>{questionTitle}</h4>
          {activeCategories.map((category) => (
            <fieldset key={category} data-testid={"faces-category-" + category} data-face-category={category}>
              <legend>{FACE_CATEGORY_LABELS[category]}</legend>
              <p>{CATEGORY_COUNTS[category]}개를 선택하세요. 현재 {selected[category].length}개 선택됨</p>
              {faceIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected[category].includes(id)}
                  aria-label={FACE_CATEGORY_LABELS[category] + " " + labelOf(id)}
                  data-testid={category + "-face-option-" + id}
                  data-face-id={id}
                  onClick={() => selectAnswer(category, id)}
                >
                  {FACE_LABELS[id]}
                </button>
              ))}
            </fieldset>
          ))}
          {!studyDisplay ? <button type="button" data-testid="faces-submit" onClick={() => submitSelection(selected)}>제출하기</button> : null}
        </div>
      ) : null}
    </section>
  );
}
