import { useId, useState } from "react";
import type {
  StudentProgressRow,
  WorkshopProgress,
} from "./classroomProgressContract";
import * as classroomProgressProjection from "./classroomProgressProjection";
import {
  TOPICS,
  TOPIC_ORDER,
  requiredQuizIds,
  type TopicId,
} from "../lesson/topics";

type ProgressStatus = "학습 전" | "진행 중" | "완료";
type StepProgress = { current: number; total: number };
type ProjectionWithStepProgress = typeof classroomProgressProjection & {
  getWorkshopStepProgress?: (
    topicId: TopicId,
    stepId: string | null,
  ) => StepProgress | null;
};

function workshopStatus(workshop: WorkshopProgress): ProgressStatus {
  const total = requiredQuizIds(workshop.topicId).length;
  const confirmed = workshop.confirmedQuizIds.length;
  if (total > 0 && confirmed >= total) {
    return "완료";
  }
  if (workshop.stepId !== null || confirmed > 0) {
    return "진행 중";
  }
  return "학습 전";
}

function workshopStepProgress(
  topicId: TopicId,
  stepId: string | null,
): StepProgress | null {
  const producer = (classroomProgressProjection as ProjectionWithStepProgress)
    .getWorkshopStepProgress;
  if (producer !== undefined) {
    return producer(topicId, stepId);
  }
  if (stepId === null) {
    return null;
  }
  const label = classroomProgressProjection.getWorkshopStepLabel(stepId);
  if (label === "") {
    return null;
  }
  const labels = TOPICS[topicId].stepIds
    .map((candidate) =>
      classroomProgressProjection.getWorkshopStepLabel(candidate),
    )
    .filter(
      (candidate, index, all) =>
        candidate !== "" && all.indexOf(candidate) === index,
    );
  const current = labels.indexOf(label) + 1;
  return current > 0 ? { current, total: labels.length } : null;
}

function progressStatusText(workshop: WorkshopProgress): string {
  const status = workshopStatus(workshop);
  if (status !== "진행 중") {
    return status;
  }
  const progress = workshopStepProgress(workshop.topicId, workshop.stepId);
  return progress === null
    ? status
    : `${status} · ${progress.current}/${progress.total}`;
}

function completedWorkshopCount(row: StudentProgressRow): number {
  return row.workshops.filter((workshop) => workshopStatus(workshop) === "완료")
    .length;
}

function WorkshopDetails({ row }: { row: StudentProgressRow }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">공방</th>
          <th scope="col">현재 단계</th>
          <th scope="col">진행 상태</th>
        </tr>
      </thead>
      <tbody>
        {TOPIC_ORDER.map((topicId) => {
          const workshop = row.workshops.find(
            (candidate) => candidate.topicId === topicId,
          );
          if (workshop === undefined) {
            return null;
          }
          const status = progressStatusText(workshop);
          const step =
            workshop.stepId === null
              ? "학습 전"
              : classroomProgressProjection.getWorkshopStepLabel(
                  workshop.stepId,
                );
          return (
            <tr key={topicId}>
              <td>{TOPICS[topicId].titleKo}</td>
              <td>{step}</td>
              <td>{status}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TeacherStudentRow({
  row,
  kickDisabled,
  onKick,
}: {
  row: StudentProgressRow;
  kickDisabled: boolean;
  onKick: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const completed = completedWorkshopCount(row);
  return (
    <li>
      <div className="teacher-student-row">
        <h3 title={row.name}>{row.name}</h3>
        <span
          aria-label={`완료한 공방 ${completed}/${TOPIC_ORDER.length}`}
        >{`공방 ${completed}/${TOPIC_ORDER.length}`}</span>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
        >
          세부 단계 보기
        </button>
        <button
          type="button"
          aria-label={`강퇴 ${row.name}`}
          disabled={kickDisabled}
          onClick={onKick}
        >
          강퇴
        </button>
      </div>
      <div id={detailsId} hidden={!expanded}>
        {expanded && <WorkshopDetails row={row} />}
      </div>
    </li>
  );
}
