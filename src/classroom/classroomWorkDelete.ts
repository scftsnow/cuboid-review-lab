import { classroomRequest } from "./classroomClient";
import {
  CLASSROOM_WORK_ROUTES,
  type ClassroomWorkDeleteResponse,
} from "./classroomWorkContract";

export async function deleteClassroomWork(token: string, workId: string) {
  const result = await classroomRequest<ClassroomWorkDeleteResponse>(
    CLASSROOM_WORK_ROUTES.delete,
    { token, workId },
  );
  if (result?.deleted !== true)
    throw new Error("작품 삭제를 확인하지 못했어요.");
}
