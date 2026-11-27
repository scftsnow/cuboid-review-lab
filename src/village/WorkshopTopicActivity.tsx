import { useMemo, useState } from "react";
import { buildLessons, progressStore } from "../lesson/lessonRuntime";
import {
  TopicPlayer,
  type LessonRegistry,
  type ProgressStore,
} from "../lesson/TopicPlayer";
import { TOPICS } from "../lesson/topics";
import { getExhibit, getState } from "../progress/store";
import { applyWorkshopQuizReward } from "../progress/workshopRewardInventory";
import type { WorkshopPart } from "../progress/workshopParts";
import { WorkshopBuild } from "./WorkshopBuild";
import { WorkshopNetEditor } from "./WorkshopNetEditor";
import {
  readWorkshopRewards,
  WorkshopRewardEditor,
} from "./WorkshopRewardEditor";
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

type WorkshopView = "learning" | "parts" | "net";

const explainSketch = (quizId: string) =>
  quizId === sketchDrawQuiz
    ? "빠진 모서리를 모두 그렸어요. 이제 받은 파츠를 꾸며 보세요."
    : "잘못 그린 모서리를 모두 찾았어요. 보는 방향에 따라 가려지는 모서리가 달라져요.";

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
  const topicSpec = useMemo(() => makeWorkshopTopicSpec(topicId), [topicId]);
  const [completed, setCompleted] = useState(
    () => correctWorkshopQuizzes(topicId).length === topic.quizzes.length,
  );
  const [view, setView] = useState<WorkshopView>("learning");
  const [rewards, setRewards] = useState<WorkshopPart[]>([]);
  const [visualTarget, setVisualTarget] = useState<HTMLDivElement | null>(null);
  const lessons = useMemo<LessonRegistry>(
    () =>
      sketch
        ? {
            SKETCH: (props) => (
              <WorkshopSketchLesson {...props} model={model} />
            ),
          }
        : buildLessons(topicId),
    [model, sketch, topicId],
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
          if (complete && correct && quizId === topic.quizzes.at(-1)?.id) {
            const parts = readWorkshopRewards(topicId);
            if (parts.length > 0) {
              setRewards(parts);
              setView("parts");
            }
          }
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
  const netTopicId =
    topicId === "NET-C" || topicId === "NET-R" ? topicId : null;
  const savedNet = netTopicId
    ? getExhibit(netTopicId === "NET-C" ? "cube" : "cuboid")
    : null;

  function openRewards() {
    const lastQuiz = topic.quizzes.at(-1);
    if (lastQuiz)
      applyWorkshopQuizReward({ topicId, quizId: lastQuiz.id, correct: true });
    setRewards(readWorkshopRewards(topicId));
    setView("parts");
  }

  if (view === "parts") {
    if (rewards.length > 0)
      return (
        <WorkshopRewardEditor
          model={model}
          topicId={topicId}
          parts={rewards}
          onClose={onClose}
        />
      );
    return (
      <WorkshopBuild
        model={model}
        mode="edit"
        onClose={onClose}
        onPrevious={() => setView("learning")}
      />
    );
  }
  if (view === "net" && netTopicId) {
    return (
      <div className="workshop-topic">
        <WorkshopWorkbench
          label="전개도 작품 수정"
          title={topic.titleKo}
          onClose={onClose}
          visual={
            <div className="workshop-topic-visual" ref={setVisualTarget} />
          }
        >
          <WorkshopNetEditor
            topicId={netTopicId}
            visualTarget={visualTarget}
            onBack={() => setView("learning")}
          />
        </WorkshopWorkbench>
      </div>
    );
  }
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
        studyDisplay={model}
        explainQuiz={sketch ? explainSketch : undefined}
        renderStep={({
          title,
          heading,
          position,
          total,
          content,
          feedback,
          previous,
          next,
        }) => (
          <WorkshopWorkbench
            label={title}
            title={`${title} · ${position}/${total}`}
            onClose={onClose}
            visual={
              <div
                className="workshop-topic-visual"
                ref={setVisualTarget}
                inert={!!feedback}
              />
            }
            feedback={feedback}
          >
            <h2>{heading}</h2>
            {content}
            <WorkshopNavigation onPrevious={previous} onNext={next} />
            {completed && position === total ? (
              <div role="group" aria-label="복습과 수정">
                <button type="button" onClick={openRewards}>
                  받은 파츠 꾸미기
                </button>
                {savedNet && netTopicId ? (
                  <button type="button" onClick={() => setView("net")}>
                    전개도 작품 수정
                  </button>
                ) : null}
              </div>
            ) : null}
          </WorkshopWorkbench>
        )}
      />
    </div>
  );
}

export default WorkshopTopicActivity;
