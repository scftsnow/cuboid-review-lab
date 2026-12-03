export const CLASSROOM_ADMIN_ROUTES = {
  rename: "classroom-rename",
  kickStudent: "student-kick",
} as const;

export interface ClassroomAdminRequests {
  rename: { token: string; className: string };
  kickStudent: { token: string; memberId: string };
}

export interface ClassroomAdminResponses {
  rename: { className: string };
  kickStudent: { kicked: true };
}
