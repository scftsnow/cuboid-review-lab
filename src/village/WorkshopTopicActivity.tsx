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
import type { VillageWorld } from "./villageScene";
import "./workshopTopic.css";

type WorkshopTopicId = Exclude<TopicId, "SOLID">;
type WorkshopView = "learning" | "parts" | "net";

export type WorkshopTopicActivityProps = {
  topicId: WorkshopTopicId;
  model: VillageWorld["model"];
  onClose: () => void;
  onReturnToVillage: () => void;
};

export function WorkshopTopicActivity({
  topicId,
  model,
  onClose,
  onReturnToVillage,
}: WorkshopTopicActivityProps) {
  const topic = TOPICS[topicId];
  const [summary] = useState(() => getTopicSummary(topicId));
  const [resumeStepId] = useState(summary.stepId);
  const [completed, setCompleted] = useState(
    () => summary.complete || isComplete(topicId),
  );
  const [view, setView] = useState<WorkshopView>("learning");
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
      steps: topic.stepIds.map((stepId) => ({
        id: stepId,
        label: stepId,
        quizId: stepQuizIds[stepId],
      })),
    };
  }, [topic]);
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

  return (
    <section className="workshop-topic" aria-label={topic.titleKo}>
      <header>
        <p>{topic.titleKo}</p>
        {view === "learning" ? (
          <button type="button" aria-label="작업대 닫기" onClick={onClose}>
            ×
          </button>
        ) : null}
      </header>
      {view === "parts" ? (
        <WorkshopBuild
          model={model}
          mode="edit"
          onClose={onClose}
          onPrevious={() => setView("learning")}
        />
      ) : view === "net" && netTopicId ? (
        <WorkshopNetEditor
          topicId={netTopicId}
          onBack={() => setView("learning")}
        />
      ) : (
        <>
          <TopicPlayer
            topicId={topicId}
            resumeStepId={resumeStepId}
            topicSpec={topicSpec}
            store={playerStore}
            lessons={lessons}
            onReturnToMap={onReturnToVillage}
          />
          {completed ? (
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
        </>
      )}
    </section>
  );
}

export default WorkshopTopicActivity;
