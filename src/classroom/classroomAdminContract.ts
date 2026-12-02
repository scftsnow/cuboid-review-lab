export const CLASSROOM_ADMIN_ROUTES = {
  rename: "classroom-rename",
  deleteWork: "work-delete",
  kickStudent: "student-kick",
} as const;

export interface ClassroomAdminRequests {
  rename: { token: string; className: string };
  deleteWork: { token: string; workId: string };
  kickStudent: { token: string; memberId: string };
}

export interface ClassroomAdminResponses {
  rename: { className: string };
  deleteWork: { deleted: true };
  kickStudent: { kicked: true };
}
