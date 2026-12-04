import { useMemo, useState } from "react";
import { buildLessons, progressStore } from "../lesson/lessonRuntime";
import {
  TopicPlayer,
  type LessonRegistry,
  type ProgressStore,
} from "../lesson/TopicPlayer";
import { TOPICS } from "../lesson/topics";
import { WorkshopNetLesson } from "../lesson/WorkshopNetLesson";
import { WorkshopNetIntroduction } from "../lesson/WorkshopNetIntroduction";
import { getExhibit, getState } from "../progress/store";
import { applyWorkshopQuizReward } from "../progress/workshopRewardInventory";
import { WorkshopNetEditor } from "./WorkshopNetEditor";
import { WorkshopRewardNotice } from "./WorkshopRewardNotice";
import { WorkshopSketchLesson } from "./WorkshopSketchLesson";
import { WorkshopNavigation, WorkshopWorkbench } from "./WorkshopWorkbench";
import {
  correctWorkshopQuizzes,
  makeWorkshopTopicSpec,
  sketchDrawQuiz,
  workshopResumeStep,
  type WorkshopTopicId,
} from "./workshopTopicSteps";
import type { VillageWorld } from "./villageScene";
import "./workshopTopic.css";

type WorkshopView = "learning" | "complete" | "net";

const explainSketch = (quizId: string) =>
  quizId === sketchDrawQuiz
    ? "빠진 모서리를 모두 그렸어요."
    : "잘못 그린 모서리를 모두 찾았어요. 보는 방향에 따라 가려지는 모서리가 달라져요.";

const explainFaces = (quizId: string) =>
  quizId === "faces-base-check"
    ? "직육면체에서 마주 보는 평행한 두 면이 한 쌍의 밑면이에요."
    : "두 밑면과 수직으로 만나는 나머지 네 면이 옆면이에요.";

const netLessonRegistry: LessonRegistry = {
  "NET-C:net-c-intro": WorkshopNetIntroduction,
  "NET-R:net-r-intro": WorkshopNetIntroduction,
  "NET-C": WorkshopNetLesson,
  "NET-R": WorkshopNetLesson,
};

const quizExplanations: Partial<
  Record<WorkshopTopicId, (quizId: string) => string>
> = {
  FACES: explainFaces,
  SKETCH: explainSketch,
};

export type WorkshopTopicActivityProps = {
  topicId: WorkshopTopicId;
  model: VillageWorld["model"];
  onClose: () => void;
};

export function WorkshopTopicActivity({
  topicId,
  model,
  onClose,
}: WorkshopTopicActivityProps) {
  const topic = TOPICS[topicId];
  const sketch = topicId === "SKETCH";
  const netTopicId =
    topicId === "NET-C" || topicId === "NET-R" ? topicId : null;
  const topicSpec = useMemo(() => makeWorkshopTopicSpec(topicId), [topicId]);
  const [completed, setCompleted] = useState(
    () => correctWorkshopQuizzes(topicId).length === topic.quizzes.length,
  );
  const [view, setView] = useState<WorkshopView>("learning");
  const [visualTarget, setVisualTarget] = useState<HTMLDivElement | null>(null);
  const [toolTarget, setToolTarget] = useState<HTMLDivElement | null>(null);
  const lessons = useMemo<LessonRegistry>(
    () =>
      sketch
        ? {
            SKETCH: (props) => (
              <WorkshopSketchLesson {...props} model={model} />
            ),
          }
        : netTopicId
          ? netLessonRegistry
          : buildLessons(topicId),
    [model, netTopicId, sketch, topicId],
  );
  const playerStore = useMemo<ProgressStore>(
    () => ({
      ...progressStore,
      getTopicSummary: () => ({}),
      isComplete: () => false,
      getAcknowledgedQuizIds: () => correctWorkshopQuizzes(topicId),
      getPendingResult(id, quizId) {
        const result = progressStore.getPendingResult?.(id, quizId);
        return result?.correct === true ? result : null;
      },
      acknowledgeFeedback(quizId) {
        const savedResult =
          getState().topicStates[topicId]?.results[quizId]?.lastResult;
        const correct = savedResult?.outcome === "correct";
        let acknowledgement: ReturnType<ProgressStore["acknowledgeFeedback"]>;
        try {
          acknowledgement = progressStore.acknowledgeFeedback(quizId);
        } catch {
          return {
            ok: false,
            message: "WORKSHOP_REWARDS_WRITE_FAILED, 다시 시도해 주세요.",
          };
        }
        if (
          !acknowledgement ||
          (typeof acknowledgement === "object" &&
            "ok" in acknowledgement &&
            acknowledgement.ok === false)
        )
          return acknowledgement;
        try {
          const reward = applyWorkshopQuizReward({
            topicId,
            quizId,
            correct,
          });
          if (!reward.ok)
            return {
              ok: false,
              message: "WORKSHOP_REWARDS_WRITE_FAILED, 다시 시도해 주세요.",
            };
          const complete =
            correctWorkshopQuizzes(topicId).length === topic.quizzes.length;
          setCompleted(complete);
          // prettier-ignore
          if (complete && correct && reward.status === "granted" && quizId === topic.quizzes.at(-1)?.id) setView("complete");
        } catch {
          return {
            ok: false,
            message: "WORKSHOP_REWARDS_WRITE_FAILED, 다시 시도해 주세요.",
          };
        }
        return acknowledgement;
      },
    }),
    [topicId, topic.quizzes],
  );
  const savedNet = netTopicId
    ? getExhibit(netTopicId === "NET-C" ? "cube" : "cuboid")
    : null;

  if (view === "complete") {
    return (
      <WorkshopRewardNotice
        topicId={topicId}
        model={model}
        title={topic.titleKo}
        onClose={onClose}
      />
    );
  }
  const netVisual = (
    <div
      className="workshop-topic-visual"
      data-net-workbench={netTopicId ? "" : undefined}
      ref={setVisualTarget}
    />
  );
  const workbenchVisual = (blocked: boolean) => (
    <div className="workshop-activity-side" inert={blocked}>
      {netTopicId ? <div data-net-anchor-plane="">{netVisual}</div> : netVisual}
    </div>
  );
  const panelTools = (
    <div className="workshop-panel-tools" ref={setToolTarget} />
  );
  return (
    <div className="workshop-topic">
      <TopicPlayer
        topicId={topicId}
        resumeStepId={workshopResumeStep(topicId)}
        topicSpec={topicSpec}
        store={playerStore}
        lessons={lessons}
        onReturnToMap={onClose}
        visualTarget={visualTarget}
        toolTarget={toolTarget}
        studyDisplay={model}
        explainQuiz={quizExplanations[topicId]}
        renderStep={({
          title,
          heading,
          position,
          total,
          content,
          feedback,
          previous,
          next,
        }) => {
          if (view === "net" && netTopicId) {
            return (
              <WorkshopWorkbench
                label="전개도 작품 수정"
                title={`${title} · ${position}/${total}`}
                onClose={onClose}
                visual={workbenchVisual(!!feedback)}
                feedback={feedback}
              >
                <WorkshopNetEditor
                  topicId={netTopicId}
                  visualTarget={visualTarget}
                  toolTarget={toolTarget}
                  onBack={() => setView("learning")}
                />
                {panelTools}
              </WorkshopWorkbench>
            );
          }
          return (
            <WorkshopWorkbench
              label={title}
              title={`${title} · ${position}/${total}`}
              onClose={onClose}
              visual={workbenchVisual(!!feedback)}
              feedback={feedback}
            >
              <h2>{heading}</h2>
              {content}
              {panelTools}
              <WorkshopNavigation
                onPrevious={previous}
                onNext={netTopicId ? undefined : next}
              />
              {completed && position === total ? (
                <div role="group" aria-label="복습과 수정">
                  <p>획득한 박스는 작품을 만들 때 사용할 수 있어요.</p>
                  {savedNet && netTopicId ? (
                    <button type="button" onClick={() => setView("net")}>
                      전개도 작품 수정
                    </button>
                  ) : null}
                </div>
              ) : null}
            </WorkshopWorkbench>
          );
        }}
      />
    </div>
  );
}
