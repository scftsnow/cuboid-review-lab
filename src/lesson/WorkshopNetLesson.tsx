import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { foldNetLayout, type FoldResult } from "../geometry/netFold";
import { gradeNet } from "../geometry/netGrade";
import type { NetLayout } from "../geometry/netLayout";
import FoldView from "../scene/FoldView";
import type { LessonProps } from "./TopicPlayer";
import { renderLessonVisual } from "./lessonVisual";
import { NetBoard } from "./NetBoard";
import { useNetFoldMotion } from "./useNetFoldMotion";
import { workshopNetCases, type WorkshopNetKind } from "./workshopNetCases";
import { buildNetMatchChallenges } from "./workshopNetMatch";
import WorkshopNetDraw from "./WorkshopNetDraw";
import { PracticeResultDialog } from "./LessonResultDialog";

type Phase = "observe" | "classify" | "match" | "build";
type Prediction = boolean | null;
// prettier-ignore
type Classification={prediction:Prediction;viewed:boolean;correct:boolean};
// prettier-ignore
const REASON_TEXT:Readonly<Record<string,string>>={DISCONNECTED_FACE:"떨어진 면이 있습니다.",FACE_OVERLAP_3D:"접힌 면이 겹칩니다.",EDGE_LENGTH_MISMATCH:"맞닿는 변의 길이가 다릅니다.",OVERLAP_2D:"평면에서 면이 겹칩니다.",UNMATCHED_EDGE:"모서리가 닫히지 않았습니다.",UNMATCHED_VERTEX:"꼭짓점이 닫히지 않았습니다."};
// prettier-ignore
const MATCH_PROMPT:Readonly<Record<string,string>>={edge:"강조된 모서리와 접었을 때 만나는 모서리를 고르세요.",vertex:"강조된 꼭짓점과 접었을 때 만나는 꼭짓점을 고르세요.",face:"강조된 면과 접었을 때 만나는 면을 고르세요."};
const CLASSIFY_QUESTION = "이 전개도는 접힐까요?";

// prettier-ignore
function phaseOf(stepId:string):Phase {if(stepId.includes("observe"))return "observe";if(stepId.includes("predict")||stepId.includes("complete"))return "classify";if(stepId.includes("correspond")||stepId.includes("fix"))return "match";return "build";}

function quizIdOf(kind: WorkshopNetKind, mode: "partial" | "full"): string {
  return (kind === "cuboid" ? "net-r-" : "net-c-") + mode + "-check";
}

// prettier-ignore
function firstReason(fold:FoldResult):string {return [...new Set(fold.reasons.map((item)=>REASON_TEXT[item.code]??"면의 위치를 확인해 보세요."))][0]??"면의 위치를 확인해 보세요.";}

function classifyExplanation(fold: FoldResult): string {
  return fold.ok
    ? "이 전개도는 접혀요."
    : `이 전개도는 접히지 않아요. ${firstReason(fold)}`;
}

export function WorkshopNetLesson(props: LessonProps): ReactElement {
  const kind: WorkshopNetKind = props.topicId === "NET-R" ? "cuboid" : "cube";
  const [phase] = useState<Phase>(() => phaseOf(props.stepId));
  const cases = useMemo(() => workshopNetCases(kind), [kind]);
  // prettier-ignore
  const observeFolds=useMemo(()=>cases.observe.map((layout)=>foldNetLayout(layout)),[cases]);
  // prettier-ignore
  const classifyFolds=useMemo(()=>cases.classify.map((layout)=>foldNetLayout(layout)),[cases]);
  const matchFold = useMemo(() => foldNetLayout(cases.match), [cases]);
  const drawFold = useMemo(() => foldNetLayout(cases.draw.layout), [cases]);
  // prettier-ignore
  const challenges=useMemo(()=>buildNetMatchChallenges(cases.match,matchFold),[cases,matchFold]);
  const [observeIndex, setObserveIndex] = useState(0);
  const [reached, setReached] = useState<readonly number[]>([]);
  const [classifyIndex, setClassifyIndex] = useState(0);
  // prettier-ignore
  const [classification,setClassification]=useState<Classification>(()=>({prediction:null,viewed:false,correct:false}));
  const pendingPrediction = useRef<Prediction>(null);
  const [practiceFeedback, setPracticeFeedback] = useState<string | null>(null);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [wrongAnswer, setWrongAnswer] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<NetLayout | null>(null);

  const motion = useNetFoldMotion((endpoint) => {
    if (endpoint !== 1) return;
    if (phase === "observe" && observeFolds[observeIndex]?.ok) {
      setReached((current) =>
        current.includes(observeIndex) ? current : [...current, observeIndex],
      );
    }
    if (phase === "classify") {
      const prediction = pendingPrediction.current;
      if (prediction === null) return;
      pendingPrediction.current = null;
      const fold = classifyFolds[classifyIndex];
      const correct = prediction === fold.ok;
      setClassification({
        prediction,
        viewed: true,
        correct,
      });
      if (correct) {
        if (classifyIndex + 1 === cases.classify.length) submitClassify();
        else setPracticeFeedback(classifyExplanation(fold));
      }
    }
    if (phase === "match") {
      const challenge = challenges[challengeIndex];
      if (
        challenge &&
        answer !== null &&
        challenge.answerIds.includes(answer)
      ) {
        setPracticeFeedback(
          "전개도를 접으면 고른 부분과 표시된 부분이 만나요.",
        );
      }
    }
  });

  // prettier-ignore
  const currentLayout=phase==="observe"?cases.observe[observeIndex]:phase==="classify"?cases.classify[classifyIndex]:phase==="match"?cases.match:cases.draw.layout;
  // prettier-ignore
  const currentFold=phase==="observe"?observeFolds[observeIndex]:phase==="classify"?classifyFolds[classifyIndex]:phase==="match"?matchFold:drawFold;
  const challenge = challenges[challengeIndex] ?? null;

  useEffect(() => {
    if (!props.stepId.includes("build")) motion.reset();
  }, [props.stepId]);

  function selectObserve(index: number): void {
    motion.reset();
    setObserveIndex(index);
  }

  function choosePrediction(prediction: boolean): void {
    if (
      pendingPrediction.current !== null ||
      classification.prediction !== null
    )
      return;
    pendingPrediction.current = prediction;
    setClassification({ prediction, viewed: false, correct: false });
    motion.reset();
    motion.fold();
  }

  function retryClassify(): void {
    pendingPrediction.current = null;
    motion.reset();
    setClassification({ prediction: null, viewed: false, correct: false });
  }

  function nextClassify(): void {
    if (!classification.correct || classifyIndex + 1 >= cases.classify.length)
      return;
    pendingPrediction.current = null;
    motion.reset();
    setClassification({ prediction: null, viewed: false, correct: false });
    setClassifyIndex(classifyIndex + 1);
  }

  function chooseMatchAnswer(partId: string): void {
    if (!challenge || answer !== null) return;
    if (!challenge.answerIds.includes(partId)) {
      setWrongAnswer(partId);
      return;
    }
    setAnswer(partId);
    setWrongAnswer(null);
    motion.fold();
  }

  function nextChallenge(): void {
    if (challengeIndex + 1 >= challenges.length) {
      props.onPracticeComplete?.();
      return;
    }
    motion.reset();
    setChallengeIndex((value) => value + 1);
    setAnswer(null);
    setWrongAnswer(null);
  }

  function confirmPractice(): void {
    setPracticeFeedback(null);
    if (phase === "classify") nextClassify();
    if (phase === "match") nextChallenge();
  }

  function submitClassify(): void {
    props.onSubmit({
      quizId: quizIdOf(kind, "partial"),
      correct: true,
      reason: `${classifyExplanation(classifyFolds[classifyIndex])} 전개도 ${cases.classify.length}개를 모두 맞혔어요.`,
    });
  }

  function completeDrawing(layout: NetLayout): void {
    const grade = gradeNet(layout, cases.draw.layout, "complete");
    if (!grade.ok || !grade.closed) return;
    setDrawing(layout);
    props.onSubmit({
      quizId: quizIdOf(kind, "full"),
      correct: true,
      netLayout: layout,
    });
  }

  const action =
    phase === "observe"
      ? "슬라이더를 움직여 전개도가 접히는 모습을 살펴보세요."
      : phase === "classify"
        ? CLASSIFY_QUESTION
        : phase === "match"
          ? challenge
            ? MATCH_PROMPT[challenge.kind]
            : "강조된 부분과 접었을 때 만나는 평면 부분을 고르세요."
          : "빠진 면을 그리세요. 맞닿는 변은 점선, 바깥쪽 변은 실선으로 그려요.";
  const matchFlat = phase === "match" && motion.progress === 0;
  // prettier-ignore
  const foldVisual=<FoldView layout={currentLayout} foldResult={currentFold} foldProgress={motion.progress}
    selectedPartId={phase==="match"&&challenge?challenge.clueId:null} readOnly studyDisplay={props.studyDisplay}
    studyScale={1.8} visible={phase!=="build"&&!matchFlat}/>;
  // prettier-ignore
  const controls=<div className="net-workbench-actions" data-net-workbench-controls="" data-phase={phase}>
    {phase!=="classify"?<p data-net-current-action="" data-net-match-clue={phase === "match" ? "" : undefined}>{action}</p>:null}
    {phase==="observe"?<>
      <label>펼치기 · 접기<input type="range" min={0} max={1} step={0.01} data-testid="fold-slider" value={motion.progress} onChange={(event)=>motion.seek(Number(event.target.value))}/></label>
      {observeIndex+1<cases.observe.length
        ? <button type="button" data-net-observe-next="" disabled={!reached.includes(observeIndex)} onClick={()=>selectObserve(observeIndex+1)}>다음 도형</button>
        : <button type="button" data-net-observe-continue="" disabled={!reached.includes(observeIndex)} onClick={()=>props.onPracticeComplete?.()}>다음 활동</button>}
    </>:null}
    {phase==="classify"?<>
      <p data-net-current-action="" data-net-classify-question=""><span data-net-classify-progress="">문제 {classifyIndex+1}/{cases.classify.length}</span> {CLASSIFY_QUESTION}</p>
      {classification.viewed?null:<div role="group" aria-label="접힘 예측">
        <button type="button" data-net-classify-predict="true" onClick={()=>choosePrediction(true)}>접혀요</button>
        <button type="button" data-net-classify-predict="false" onClick={()=>choosePrediction(false)}>접히지 않아요</button>
      </div>}
      {classification.viewed?<>
        {!classification.correct?<p role="status" data-net-classify-feedback="">다시 생각해 보세요. {classifyExplanation(classifyFolds[classifyIndex])}</p>:null}
        {!classification.correct?<button type="button" data-net-classify-retry="" onClick={retryClassify}>다시 고르기</button>:null}
      </>:null}
    </>:null}
    {phase==="match"&&wrongAnswer?<p role="status" data-net-match-feedback="">다시 골라 보세요.</p>:null}
    {phase==="build"&&drawing?<p role="status" data-net-build-status="">완성한 전개도를 저장했습니다.</p>:null}
  </div>;
  // prettier-ignore
  const visual=phase==="build"?<WorkshopNetDraw layout={cases.draw.layout} missingFace={cases.draw.missingFace} visualTarget={props.visualTarget} toolTarget={props.toolTarget} onComplete={completeDrawing}/>:<>
    {matchFlat&&challenge ? <NetBoard kind={kind} mode="predict" sideLengths={cases.match.sideLengths} layout={cases.match} editable={false} pickKind={challenge.kind} highlightedPartIds={answer?[challenge.clueId,answer]:[challenge.clueId]} selectedPartId={answer} onSelect={chooseMatchAnswer}/> : null}
    {foldVisual}
  </>;

  // prettier-ignore
  return <section className="workshop-net-lesson" data-net-workbench="" data-topic={props.topicId} data-phase={phase}>
    {renderLessonVisual(controls,props.toolTarget)}
    {renderLessonVisual(visual,props.visualTarget)}
    {practiceFeedback?<PracticeResultDialog correct explanation={practiceFeedback} onConfirm={confirmPractice}/>:null}
  </section>;
}

export default WorkshopNetLesson;
