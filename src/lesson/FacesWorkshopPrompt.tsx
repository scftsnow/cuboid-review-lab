// prettier-ignore
import { useEffect, useMemo, useRef, useState } from "react";
// prettier-ignore
import type { LessonProps } from "./TopicPlayer";
// prettier-ignore
import { renderLessonVisual } from "./lessonVisual";
// prettier-ignore
import { FACES_WORKSHOP_STEP_LABELS, findTopic } from "./topics";
// prettier-ignore
import { advanceBasePairPractice, createBasePairPractice, selectBasePair, type BasePairPractice } from "./facesPairPractice";
// prettier-ignore
import { baseFaceRelations, type SolidTopology } from "../geometry/faceRelations";
// prettier-ignore
import { getSolidTopology, type BoxTopology, type FaceId as SolidFaceId } from "../geometry/solid";
// prettier-ignore
import { buildSolidScene } from "../scene/solidScene";
// prettier-ignore
import { useStudyDisplay } from "../scene/useStudyDisplay";

export { FACES_WORKSHOP_STEP_LABELS };
// prettier-ignore
export type FacePickCategory = "opposite" | "side" | "parallel" | "perpendicular";
// prettier-ignore
export const FACE_CATEGORY_LABELS: Record<FacePickCategory, string> = { opposite: "다른 밑면", side: "옆면", parallel: "평행인 면", perpendicular: "수직인 면" };

type Stage = "base-explain" | "base-select" | "side-select";
type StageCopy = { title: string; instruction: string };

// prettier-ignore
const EXAMPLE_PAIR_IDS: readonly SolidFaceId[] = ["fTop", "fBottom"];
// prettier-ignore
const SIDE_ROUNDS: readonly (readonly [SolidFaceId, SolidFaceId])[] = [["fTop", "fBottom"], ["fFront", "fBack"], ["fLeft", "fRight"]];
// prettier-ignore
const PAIR_COLORS: readonly number[] = [0xff4d4d, 0x35c46a, 0x3f7bff];
// prettier-ignore
const FACE_LABELS: Record<SolidFaceId, string> = { fBack: "뒷면", fFront: "앞면", fBottom: "아랫면", fTop: "윗면", fLeft: "왼쪽 면", fRight: "오른쪽 면" };
const FACES_QUIZZES = findTopic("FACES")?.quizzes ?? [];
// prettier-ignore
const STAGE_COPY: Readonly<Record<Stage, StageCopy>> = {
  "base-explain": { title: FACES_WORKSHOP_STEP_LABELS["faces-base"], instruction: "마주 보는 두 면은 평행합니다. 윗면과 아랫면처럼 반대쪽에 있는 두 면이 밑면쌍이에요." },
  "base-select": { title: FACES_WORKSHOP_STEP_LABELS["faces-find"], instruction: "마주 보는 평행한 세 쌍을 모두 찾으세요. 직육면체를 끝내면 정육면체에서 세 쌍을 다시 찾습니다." },
  "side-select": { title: FACES_WORKSHOP_STEP_LABELS["faces-select"], instruction: "빨간 두 면이 지금 밑면쌍이에요. 손가락으로 직육면체를 끌어 돌려 숨은 면을 찾고 빨간 면을 제외한 네 면을 눌러 보세요. 두 밑면과 수직으로 만나는 나머지 네 면이 옆면이에요." },
};

// prettier-ignore
function resolveQuiz(quizId: string | undefined, stepId: string, stage: Stage) { const byId = FACES_QUIZZES.find((quiz) => quiz.id === quizId); const byStep = FACES_QUIZZES.find((quiz) => quiz.stepId === stepId); return byId ?? byStep ?? (stage === "side-select" ? FACES_QUIZZES.find((quiz) => quiz.kind === "face-relation") ?? null : null); }
// prettier-ignore
function stageOf(stepId: string, kind: string | undefined): Stage { if (stepId === "faces-find" || kind === "base-face") return "base-select"; if (stepId === "faces-select" || stepId === "faces-relations" || kind === "face-relation") return "side-select"; return "base-explain"; }
// prettier-ignore
function toRelationTopology(topology: BoxTopology): SolidTopology { return { faces: topology.faces.map((face) => { const opposite = topology.faces.find((candidate) => face.vertexIds.every((vertexId) => !candidate.vertexIds.includes(vertexId))); const oppositeId = opposite?.id ?? ""; return { id: face.id, oppositeId, sideIds: topology.faces.filter((candidate) => candidate.id !== face.id && candidate.id !== oppositeId).map((candidate) => candidate.id) }; }) }; }
// prettier-ignore
function isFaceId(id: string | null): id is SolidFaceId { return id !== null && Object.hasOwn(FACE_LABELS, id); }
// prettier-ignore
function sideConfirmationText(pair: readonly [SolidFaceId, SolidFaceId], sides: readonly SolidFaceId[]): string { const names = sides.map((id) => FACE_LABELS[id]).join(", "); return FACE_LABELS[pair[0]] + "과 " + FACE_LABELS[pair[1]] + "을 밑면쌍으로 두고 두 밑면과 수직으로 만나는 옆면 네 개(" + names + ")를 모두 찾았습니다."; }

// prettier-ignore
export function FacesWorkshopLesson({ stepId, quizId, onSubmit, toolTarget, studyDisplay }: LessonProps) {
  const quizKind = quizId ? FACES_QUIZZES.find((quiz) => quiz.id === quizId)?.kind : undefined;
  const stage = stageOf(stepId, quizKind);
  const quiz = resolveQuiz(quizId, stepId, stage);
  const [practice, setPractice] = useState<BasePairPractice>(createBasePairPractice);
  const [sideRound, setSideRound] = useState(0);
  const [sideSelection, setSideSelection] = useState<readonly SolidFaceId[]>([]);
  const [sideConfirmation, setSideConfirmation] = useState<string | null>(null);
  const [baseConfirmed, setBaseConfirmed] = useState(false);
  const sideSubmitted = useRef(false);
  const solidKind = practice.solid;
  // prettier-ignore
  const topology = useMemo(() => getSolidTopology(solidKind === "cube" ? "solid-cube" : "solid-cuboid"), [solidKind]);
  // prettier-ignore
  const relationTopology = useMemo(() => topology.ok ? toRelationTopology(topology.value) : null, [topology]);
  // prettier-ignore
  const sidePair = SIDE_ROUNDS[sideRound] ?? SIDE_ROUNDS[0];
  // prettier-ignore
  const sideRelations = useMemo(() => relationTopology ? baseFaceRelations(relationTopology, sidePair[0]) : null, [relationTopology, sidePair[0]]);
  const sideIds: readonly SolidFaceId[] = sideRelations?.ok ? sideRelations.relations.sides.filter(isFaceId) : [];
  // prettier-ignore
  const scene = useMemo(() => topology.ok ? buildSolidScene(topology.value, { opaqueFaces: false }) : null, [topology]);
  const facePickables = useMemo(
    () =>
      (scene?.pickables ?? []).filter((part) =>
        isFaceId(part.userData.pickId ?? null),
      ),
    [scene],
  );
  const copy = STAGE_COPY[stage];
  // prettier-ignore
  const progress = stage === "base-select" ? `${practice.found}/3` : stage === "side-select" ? `${sideSelection.length}/4` : null;
  const roundLabel = stage === "side-select" ? `${sideRound + 1}/3` : null;
  const sideComplete = sideIds.length > 0 && sideIds.every((id) => sideSelection.includes(id));
  // prettier-ignore
  function oppositeOf(id: SolidFaceId): string { return relationTopology?.faces.find((face) => face.id === id)?.oppositeId ?? ""; }
  // prettier-ignore
  function submitBase(correct: boolean, selected: readonly string[], expected: readonly string[], reason: string, reasonCode: string, hint: string): void { if (quiz) onSubmit({ quizId: quiz.id, correct, reason, reasonCode, hint, solidKind, stepId, stage, selected: [...selected], expected: [...expected] }); }
  function handleBasePick(id: string | null): void {
    if (!isFaceId(id) || practice.found === 3) return;
    const oppositeId = oppositeOf(id);
    // prettier-ignore
    const next = selectBasePair(practice, id, oppositeId.length > 0 ? oppositeId : null);
    if (next.feedback === "wrong-pair") {
      setPractice({ ...next, firstFace: null });
      submitBase(false, [id], [], "인접한 두 면 또는 같은 면은 마주 보는 평행한 쌍이 아닙니다.", "WRONG_FACES", "한 면을 누른 뒤 그 면과 모서리를 공유하지 않는 면을 누르세요.");
      return;
    }
    setPractice(next);
  }
  function confirmBasePairs(): void {
    if (baseConfirmed || practice.found !== 3 || practice.solid !== "cube") return;
    submitBase(true, practice.pairs.flat(), practice.pairs.flat(), "마주 보는 평행한 세 쌍을 모두 찾았습니다.", "CORRECT", "");
    setBaseConfirmed(true);
  }
  function handleSidePick(id: string | null): void {
    if (!isFaceId(id) || sidePair.includes(id) || sideSelection.includes(id) || !sideIds.includes(id)) return;
    const next = [...sideSelection, id];
    setSideSelection(next);
    if (!sideIds.every((faceId) => next.includes(faceId)) || sideRound < SIDE_ROUNDS.length - 1) return;
    if (!quiz || sideSubmitted.current) return;
    sideSubmitted.current = true;
    const reason = sideConfirmationText(sidePair, sideIds);
    setSideConfirmation(reason);
    onSubmit({ quizId: quiz.id, correct: true, reason, reasonCode: "CORRECT", hint: "", solidKind, stepId, stage, selected: [...next], expected: [...sideIds] });
  }
  // prettier-ignore
  function handlePick(id: string | null): void { if (stage === "base-select") handleBasePick(id); if (stage === "side-select") handleSidePick(id); }
  // prettier-ignore
  useStudyDisplay(studyDisplay, scene?.scene ?? null, facePickables, { scale: 1.05, onPick: handlePick });
  useEffect(() => {
    sideSubmitted.current = false;
    setSideRound(0);
    setSideSelection([]);
    setSideConfirmation(null);
  }, [stage, solidKind]);
  useEffect(() => {
    if (!studyDisplay) return;
    const colors: Record<string, number> = {};
    // prettier-ignore
    const paint = (ids: readonly string[], color: number) => { for (const id of ids) colors[id] = color; };
    if (stage === "base-explain") paint(EXAMPLE_PAIR_IDS, PAIR_COLORS[0]);
    if (stage === "base-select") { practice.pairs.forEach((pair, index) => paint(pair, PAIR_COLORS[index % PAIR_COLORS.length])); if (practice.firstFace) colors[practice.firstFace] = 0xffc857; }
    if (stage === "side-select") { paint(sidePair, PAIR_COLORS[0]); paint(sideSelection, PAIR_COLORS[1]); }
    studyDisplay.highlight(facePickables, Object.keys(colors), colors);
  }, [facePickables, practice, sidePair, sideSelection, stage, studyDisplay]);
  if (!studyDisplay) return null;
  // prettier-ignore
  const nextSolid = stage === "base-select" && practice.found === 3 && solidKind === "cuboid";
  // prettier-ignore
  const confirmBase = stage === "base-select" && practice.found === 3 && solidKind === "cube";
  // prettier-ignore
  const panel = <div className="workbench-row" role="group" aria-label="면 성질 진행">{roundLabel ? <span data-testid="faces-side-round">{roundLabel}</span> : null}{progress ? <span data-testid="faces-selection-count">{progress}</span> : null}{nextSolid ? <button type="button" data-testid="faces-next-solid" onClick={() => setPractice(advanceBasePairPractice(practice))}>다음 문제</button> : null}{confirmBase && !baseConfirmed ? <button type="button" data-testid="faces-check-answer" onClick={confirmBasePairs}>정답 확인</button> : null}{baseConfirmed ? <span data-testid="faces-base-confirmed">정답 확인 완료</span> : null}{sideComplete && sideRound < SIDE_ROUNDS.length - 1 ? <button type="button" data-testid="faces-side-next" onClick={() => { setSideRound(sideRound + 1); setSideSelection([]); }}>다음 차례</button> : null}{sideConfirmation ? <span data-testid="faces-side-confirmed">{sideConfirmation}</span> : null}</div>;
  return (
    <section data-testid="faces-lesson" aria-label="면의 성질 공방" data-stage={stage} data-solid-kind={solidKind}>
      <p data-testid="faces-explain">{copy.instruction}</p>
      {quizId && !quiz ? <p role="alert" data-testid="faces-quiz-catalog-error">주제 문제 정보를 찾을 수 없습니다.</p> : null}
      {renderLessonVisual(panel, toolTarget)}
    </section>
  );
}

export default FacesWorkshopLesson;
