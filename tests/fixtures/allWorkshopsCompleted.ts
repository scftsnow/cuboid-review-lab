import type { createClassroomDirectory } from "../../src/classroom/server/classroomDirectory";
import { TOPIC_ORDER, requiredQuizIds } from "../../src/lesson/topics";

export function allWorkshopsCompleted() {
  return TOPIC_ORDER.map((topicId) => ({
    topicId,
    stepId: null,
    confirmedQuizIds: [...requiredQuizIds(topicId)],
  }));
}

type Directory = ReturnType<typeof createClassroomDirectory>;

export function joinAfterClearingWorkshops(
  directory: Directory,
  form: Parameters<Directory["join"]>[0],
) {
  const student = directory.join(form);
  directory.updateProgress({
    token: student.token,
    workshops: allWorkshopsCompleted(),
  });
  return student;
}
