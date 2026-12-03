import type { IncomingMessage, ServerResponse } from "node:http";

export const shortInvitePath = "/i/";

export function createStudentInviteRedirect(
  resolveStudentInvite: (code: string) => string | undefined,
) {
  return (request: IncomingMessage, response: ServerResponse): boolean => {
    if (request.method !== "GET") return false;
    const match = /^\/i\/([A-Za-z0-9_-]{32})$/.exec(request.url ?? "");
    if (!match) return false;
    const destination = resolveStudentInvite(match[1]);
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    if (destination) {
      response.writeHead(302, { Location: destination });
      response.end();
    } else {
      response.writeHead(410, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("초대가 만료됐어요. 선생님에게 새 QR을 받아 주세요.");
    }
    return true;
  };
}
