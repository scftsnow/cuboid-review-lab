import { useMemo, useState } from "react";
import { buildLessons, progressStore } from "../lesson/lessonRuntime";
import {
  TopicPlayer,
  type LessonRegistry,
  type ProgressStore,
} from "../lesson/TopicPlayer";
import { TOPICS } from "../lesson/topics";
import { isAcknowledgedCorrect } from "../progress/progressSnapshot";
import { getExhibit, getState, isComplete } from "../progress/store";
import {
  applyWorkshopQuizReward,
  readWorkshopRewardLedger,
} from "../progress/workshopRewardInventory";
import { findRewardRuleByTopic } from "../progress/workshopRewardRules";
import type { WorkshopPart } from "../progress/workshopParts";
import { WorkshopBuild } from "./WorkshopBuild";
import { WorkshopNetEditor } from "./WorkshopNetEditor";
import { WorkshopSketchLesson } from "./WorkshopSketchLesson";
import { WorkshopNavigation, WorkshopWorkbench } from "./WorkshopWorkbench";
import {
  makeWorkshopTopicSpec,
  sketchDrawQuiz,
  workshopResumeStep,
  type WorkshopTopicId,
} from "./workshopTopicSteps";
import type { VillageWorld } from "./villageScene";
import "./workshopTopic.css";

type WorkshopView = "learning" | "parts" | "net";

function acknowledgedSketchQuizzes() {
  const results = getState().topicStates.SKETCH?.results;
  return TOPICS.SKETCH.quizzes
    .filter(({ id }) => isAcknowledgedCorrect(results?.[id]))
    .map(({ id }) => id);
}

function sketchReward() {
  const id = findRewardRuleByTopic("SKETCH")?.parts[0]?.id;
  return readWorkshopRewardLedger().parts.find((part) => part.id === id);
}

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
  const [completed, setCompleted] = useState(() =>
    sketch
      ? acknowledgedSketchQuizzes().length === topic.quizzes.length
      : isComplete(topicId),
  );
  const [view, setView] = useState<WorkshopView>("learning");
  const [selectedReward, setSelectedReward] = useState<WorkshopPart>();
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
      ...(sketch
        ? {
            getTopicSummary: () => ({}),
            isComplete: () => false,
            getAcknowledgedQuizIds: acknowledgedSketchQuizzes,
            getPendingResult(id: string, quizId: string) {
              const result = progressStore.getPendingResult?.(id, quizId);
              return result?.correct === true ? result : null;
            },
          }
        : {}),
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
          if (sketch && quizId === sketchDrawQuiz && correct) {
            const part = sketchReward();
            if (part) {
              setSelectedReward(part);
              setView("parts");
            }
          }
        } catch {
          return {
            ok: false,
            message: "WORKSHOP_REWARDS_WRITE_FAILED, 다시 시도해 주세요.",
          };
        }
        setCompleted(
          sketch
            ? acknowledgedSketchQuizzes().length === topic.quizzes.length
            : isComplete(topicId),
        );
        return acknowledgement;
      },
    }),
    [topicId, sketch, topic.quizzes.length],
  );
  const netTopicId =
    topicId === "NET-C" || topicId === "NET-R" ? topicId : null;
  const savedNet = netTopicId
    ? getExhibit(netTopicId === "NET-C" ? "cube" : "cuboid")
    : null;

  if (view === "parts") {
    return (
      <WorkshopBuild
        model={model}
        mode="edit"
        initialReward={selectedReward}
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
                <button
                  type="button"
                  onClick={() => {
                    setSelectedReward(sketch ? sketchReward() : undefined);
                    setView("parts");
                  }}
                >
                  {sketch ? "받은 파츠 꾸미기" : "부품 수정"}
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
