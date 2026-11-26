import { useEffect, useRef } from "react";
import { publishStudentProgress } from "./classroomClient";
import type { ClassroomSession } from "./classroomContract";
import { projectWorkshopProgress } from "./classroomProgressProjection";
import { getState } from "../progress/store";

const POLL_INTERVAL_MS = 2000;

type WorkshopProgressRows = ReturnType<typeof projectWorkshopProgress>;

function signature(workshops: WorkshopProgressRows): string {
  return JSON.stringify(workshops);
}

export function StudentProgressPublisher({
  session,
}: {
  session: ClassroomSession;
}) {
  const lastSent = useRef<string | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (session.role !== "student" || !session.token) return;
    const controller = new AbortController();

    const publish = async () => {
      if (sending.current || controller.signal.aborted) return;
      const workshops = projectWorkshopProgress(getState());
      const next = signature(workshops);
      if (next === lastSent.current) return;

      sending.current = true;
      try {
        await publishStudentProgress(
          session.token,
          workshops,
          controller.signal,
        );
        if (!controller.signal.aborted) lastSent.current = next;
      } catch {
        // 다음 주기에 같은 서명으로 다시 시도한다.
      } finally {
        sending.current = false;
      }
    };

    void publish();
    const timer = window.setInterval(() => void publish(), POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [session.role, session.token]);

  return null;
}
