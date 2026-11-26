import { useMemo, useState } from "react";
import { buildLessons, progressStore } from "../lesson/lessonRuntime";
import { TopicPlayer, type TopicSpec } from "../lesson/TopicPlayer";
import { TOPICS, type TopicId } from "../lesson/topics";
import { getTopicSummary } from "../progress/store";
import "./workshopTopic.css";

type WorkshopTopicId = Exclude<TopicId, "SOLID">;

export type WorkshopTopicActivityProps = {
  topicId: WorkshopTopicId;
  onClose: () => void;
  onReturnToVillage: () => void;
};

export function WorkshopTopicActivity({
  topicId,
  onClose,
  onReturnToVillage,
}: WorkshopTopicActivityProps) {
  const topic = TOPICS[topicId];
  const [resumeStepId] = useState(() => getTopicSummary(topicId).stepId);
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

  return (
    <section className="workshop-topic" aria-label={topic.titleKo}>
      <header>
        <p>{topic.titleKo}</p>
        <button type="button" aria-label="작업대 닫기" onClick={onClose}>
          ×
        </button>
      </header>
      <TopicPlayer
        topicId={topicId}
        resumeStepId={resumeStepId}
        topicSpec={topicSpec}
        store={progressStore}
        lessons={lessons}
        onReturnToMap={onReturnToVillage}
      />
    </section>
  );
}

export default WorkshopTopicActivity;
