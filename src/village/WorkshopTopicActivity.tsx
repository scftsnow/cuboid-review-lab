import { useMemo, useState } from "react";
import { buildLessons, progressStore } from "../lesson/lessonRuntime";
import {
  TopicPlayer,
  type ProgressStore,
  type TopicSpec,
} from "../lesson/TopicPlayer";
import { TOPICS, type TopicId } from "../lesson/topics";
import {
  getExhibit,
  getState,
  getTopicSummary,
  isComplete,
} from "../progress/store";
import { applyWorkshopQuizReward } from "../progress/workshopRewardInventory";
import { WorkshopBuild } from "./WorkshopBuild";
import { WorkshopNetEditor } from "./WorkshopNetEditor";
import { WorkshopNavigation, WorkshopWorkbench } from "./WorkshopWorkbench";
import type { VillageWorld } from "./villageScene";
import "./workshopTopic.css";

type WorkshopTopicId = Exclude<TopicId, "SOLID">;
type WorkshopView = "learning" | "parts" | "net";
const netSteps = [
  "전개도 살펴보기",
  "접히는 모양 예상하기",
  "같은 면과 모서리 찾기",
  "전개도 고치기",
  "빠진 면 채우기",
  "전개도 만들기",
];
const stepHeadings: Record<WorkshopTopicId, readonly string[]> = {
  SKETCH: [
    "도형과 겨냥도 살펴보기",
    "가려진 모서리 예상하기",
    "잘못 그린 선 고치기",
    "빠진 모서리 그리기",
    "겨냥도 완성하기",
  ],
  FACES: [
    "밑면과 옆면 살펴보기",
    "밑면과 옆면 찾기",
    "평행과 수직 살펴보기",
    "평행인 면과 수직인 면 찾기",
  ],
  "NET-C": netSteps,
  "NET-R": netSteps,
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
  const [completed, setCompleted] = useState(() => isComplete(topicId));
  const [view, setView] = useState<WorkshopView>("learning");
  const [visualTarget, setVisualTarget] = useState<HTMLDivElement | null>(null);
  const lessons = useMemo(() => buildLessons(topicId), [topicId]);
  const topicSpec = useMemo<TopicSpec>(() => {
    const stepQuizIds = Object.fromEntries(
      topic.quizzes.map((quiz) => [quiz.stepId, quiz.id]),
    );
    return {
      id: topic.id,
      titleKo: topic.titleKo,
      requiredQuizIds: topic.quizzes.map((quiz) => quiz.id),
      stepQuizIds,
      steps: topic.stepIds.map((stepId, index) => ({
        id: stepId,
        label: stepHeadings[topicId][index],
        quizId: stepQuizIds[stepId],
      })),
    };
  }, [topic, topicId]);
  const playerStore = useMemo<ProgressStore>(
    () => ({
      ...progressStore,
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
        } catch {
          return {
            ok: false,
            message: "WORKSHOP_REWARDS_WRITE_FAILED, 다시 시도해 주세요.",
          };
        }
        setCompleted(isComplete(topicId));
        return acknowledgement;
      },
    }),
    [topicId],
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
        resumeStepId={getTopicSummary(topicId).stepId}
        topicSpec={topicSpec}
        store={playerStore}
        lessons={lessons}
        onReturnToMap={onClose}
        visualTarget={visualTarget}
        studyDisplay={model}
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
                <button type="button" onClick={() => setView("parts")}>
                  부품 수정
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
