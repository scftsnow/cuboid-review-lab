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

type Phase = "observe" | "classify" | "match" | "build";
type Prediction = boolean | null;
// prettier-ignore
type Classification={prediction:Prediction;viewed:boolean;correct:boolean};
// prettier-ignore
const REASON_TEXT:Readonly<Record<string,string>>={DISCONNECTED:"떨어진 면이 있습니다.",FACE_OVERLAP_3D:"접힌 면이 겹칩니다.",EDGE_LENGTH_MISMATCH:"맞닿는 변의 길이가 다릅니다.",OVERLAP_2D:"평면에서 면이 겹칩니다.",UNMATCHED_EDGE:"모서리가 닫히지 않았습니다.",UNMATCHED_VERTEX:"꼭짓점이 닫히지 않았습니다."};
// prettier-ignore
const MATCH_PROMPT:Readonly<Record<string,string>>={edge:"강조된 모서리와 접었을 때 만나는 모서리를 고르세요.",vertex:"강조된 꼭짓점과 접었을 때 만나는 꼭짓점을 고르세요.",face:"강조된 면과 접었을 때 만나는 면을 고르세요."};
const CLASSIFY_QUESTION = "이 전개도는 접힐까요?";

// prettier-ignore
function phaseOf(stepId:string):Phase {if(stepId.includes("observe"))return "observe";if(stepId.includes("predict")||stepId.includes("complete"))return "classify";if(stepId.includes("correspond")||stepId.includes("fix"))return "match";return "build";}

function quizIdOf(kind: WorkshopNetKind, mode: "partial" | "full"): string {
  return (kind === "cuboid" ? "net-r-" : "net-c-") + mode + "-check";
}

// prettier-ignore
function reasonsOf(fold:FoldResult):string {const messages=[...new Set(fold.reasons.map((item)=>REASON_TEXT[item.code]??"면의 위치를 확인해 보세요."))];return messages.join(" ");}
// prettier-ignore
function briefReason(fold:FoldResult):string {const reason=reasonsOf(fold).split(" ")[0]??"";return reason?" "+reason:"";}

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
  const [classifySubmitted, setClassifySubmitted] = useState(false);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [wrongAnswer, setWrongAnswer] = useState<string | null>(null);
  // prettier-ignore
  const [confirmed,setConfirmed]=useState<readonly boolean[]>(()=>challenges.map(()=>false));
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
      setClassification({
        prediction,
        viewed: true,
        correct: prediction === classifyFolds[classifyIndex].ok,
      });
    }
    if (phase === "match") {
      const challenge = challenges[challengeIndex];
      if (
        challenge &&
        answer !== null &&
        challenge.answerIds.includes(answer)
      ) {
        setConfirmed((current) =>
          current.map((value, index) =>
            index === challengeIndex ? true : value,
          ),
        );
      }
    }
  });

  // prettier-ignore
  const currentLayout=phase==="observe"?cases.observe[observeIndex]:phase==="classify"?cases.classify[classifyIndex]:phase==="match"?cases.match:cases.draw.layout;
  // prettier-ignore
  const currentFold=phase==="observe"?observeFolds[observeIndex]:phase==="classify"?classifyFolds[classifyIndex]:phase==="match"?matchFold:drawFold;
  const challenge = challenges[challengeIndex] ?? null;
  // prettier-ignore
  const matchReady=challenges.length>0&&confirmed.length===challenges.length&&confirmed.every(Boolean);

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
    if (!challenge || confirmed[challengeIndex]) return;
    if (!challenge.answerIds.includes(partId)) {
      setAnswer(null);
      setWrongAnswer(partId);
      return;
    }
    setAnswer(partId);
    setWrongAnswer(null);
  }

  function nextChallenge(): void {
    if (!confirmed[challengeIndex] || challengeIndex + 1 >= challenges.length)
      return;
    motion.reset();
    setChallengeIndex((value) => value + 1);
    setAnswer(null);
    setWrongAnswer(null);
  }

  function submitClassify(): void {
    if (
      !classification.correct ||
      classifyIndex + 1 !== cases.classify.length ||
      classifySubmitted
    )
      return;
    setClassifySubmitted(true);
    props.onSubmit({
      quizId: quizIdOf(kind, "partial"),
      correct: true,
      reason: "네 가지 전개도를 접어 확인했습니다.",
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
      ? "세 전개도를 각각 끝까지 접어 보세요."
      : phase === "classify"
        ? CLASSIFY_QUESTION
        : phase === "match"
          ? challenge
            ? MATCH_PROMPT[challenge.kind]
            : "강조된 부분과 접었을 때 만나는 평면 부분을 고르세요."
          : "빠진 면을 실선과 점선으로 그려 완성하세요.";
  // prettier-ignore
  const foldControls=<div className="workbench-row" role="group" aria-label="접기 조작">
    <button type="button" data-net-view="flat" onClick={()=>motion.seek(0)}>펼친 모습</button>
    <button type="button" data-net-view="fold" onClick={()=>motion.fold()}>천천히 접기</button>
    <button type="button" data-net-fold-end="" onClick={()=>motion.seek(1)}>끝까지 접기</button>
    <button type="button" data-net-unfold="" onClick={()=>motion.unfold()}>천천히 펼치기</button>
    <label>접는 정도<input type="range" min={0} max={1} step={0.01} data-testid="fold-slider" value={motion.progress} onChange={(event)=>motion.seek(Number(event.target.value))}/></label>
  </div>;
  // prettier-ignore
  const foldVisual=<FoldView layout={currentLayout} foldResult={currentFold} foldProgress={motion.progress}
    selectedPartId={phase==="match"&&challenge?challenge.clueId:null} readOnly studyDisplay={props.studyDisplay}
    visible={phase!=="build"}/>;
  // prettier-ignore
  const controls=<div className="net-workbench-actions" data-net-workbench-controls="" data-phase={phase}>
    {phase!=="classify"?<p data-net-current-action="" data-net-match-clue={phase === "match" ? "" : undefined}>{action}</p>:null}
    {phase==="observe"?<>
      <div role="group" aria-label="전개도 고르기">{cases.observe.map((_layout,index)=><button key={index} type="button" data-net-observe-sample={index} aria-pressed={observeIndex===index} onClick={()=>selectObserve(index)}>{index+1}번 전개도</button>)}</div>
      {foldControls}
      <span data-net-observe-progress="">{reached.length}/3</span>
      <button type="button" data-net-observe-continue="" disabled={reached.length<3} onClick={()=>props.onPracticeComplete?.()}>다음 활동</button>
    </>:null}
    {phase==="classify"?<>
      <p data-net-current-action="" data-net-classify-question="" style={{margin:0}}><span data-net-classify-progress="">문제 {classifyIndex+1}/4</span> {CLASSIFY_QUESTION}</p>
      {classification.viewed?null:<div role="group" aria-label="접힘 예측">
        <button type="button" data-net-classify-predict="true" onClick={()=>choosePrediction(true)}>접혀요</button>
        <button type="button" data-net-classify-predict="false" onClick={()=>choosePrediction(false)}>접히지 않아요</button>
      </div>}
      {classification.viewed?<>
        <p role="status" data-net-classify-feedback="" style={{margin:0}}>{classification.correct?"맞았어요. ":"다시 생각해 보세요. "}{classifyFolds[classifyIndex].ok?"이 전개도는 접혀요.":"이 전개도는 접히지 않아요."}{classification.correct?"":briefReason(classifyFolds[classifyIndex])}</p>
        {classification.correct?(classifyIndex+1===cases.classify.length?<button type="button" data-net-classify-submit="" disabled={classifySubmitted} onClick={submitClassify}>{classifySubmitted?"제출 완료":"다음 활동"}</button>:<button type="button" data-net-classify-next="" onClick={nextClassify}>다음 문제</button>):<button type="button" data-net-classify-retry="" onClick={retryClassify}>다시 고르기</button>}
      </>:null}
    </>:null}
    {phase==="match"&&challenge?<>
      <NetBoard kind={kind} mode="predict" sideLengths={cases.match.sideLengths} layout={cases.match} editable={false} highlightedPartIds={[challenge.clueId]} selectedPartId={answer} controlTarget={props.toolTarget} onSelect={chooseMatchAnswer}/>
      <p role="status" data-net-match-feedback="">{wrongAnswer?"다시 골라 보세요.":confirmed[challengeIndex]?"접어서 확인했습니다.":answer?"접어서 확인해 보세요.":"평면에서 짝을 고르세요."}</p>
      <button type="button" data-net-match-fold="" disabled={!answer||confirmed[challengeIndex]} onClick={()=>motion.fold()}>접어 확인</button>
      <span data-net-match-progress="">{confirmed.filter(Boolean).length}/{challenges.length}</span>
      {challengeIndex+1<challenges.length?<button type="button" data-net-match-next="" disabled={!confirmed[challengeIndex]} onClick={nextChallenge}>다음 문제</button>:<button type="button" data-net-match-continue="" disabled={!matchReady} onClick={()=>props.onPracticeComplete?.()}>다음 활동</button>}
    </>:null}
    {phase==="build"?<p role="status" data-net-build-status="">{drawing?"완성한 전개도를 저장했습니다.":"여섯 면이 닫히도록 그려 주세요."}</p>:null}
  </div>;
  // prettier-ignore
  const visual=phase==="build"?<WorkshopNetDraw layout={cases.draw.layout} missingFace={cases.draw.missingFace} visualTarget={props.visualTarget} toolTarget={props.toolTarget} onComplete={completeDrawing}/>:foldVisual;

  // prettier-ignore
  return <section className="workshop-net-lesson" data-net-workbench="" data-topic={props.topicId} data-phase={phase}>
    {renderLessonVisual(visual,props.visualTarget)}
    {renderLessonVisual(controls,props.toolTarget)}
  </section>;
}

export default WorkshopNetLesson;
