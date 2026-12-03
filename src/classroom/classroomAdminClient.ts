import { classroomRequest } from "./classroomClient";
import {
  CLASSROOM_ADMIN_ROUTES,
  type ClassroomAdminRequests,
  type ClassroomAdminResponses,
} from "./classroomAdminContract";

export function postClassroomAdmin<Action extends keyof ClassroomAdminRequests>(
  action: Action,
  payload: ClassroomAdminRequests[Action],
) {
  return classroomRequest<ClassroomAdminResponses[Action]>(
    CLASSROOM_ADMIN_ROUTES[action],
    payload,
  );
}
