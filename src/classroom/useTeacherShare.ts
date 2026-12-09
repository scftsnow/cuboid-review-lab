import { useEffect, useState } from "react";
import {
  requestTeacherShare,
  type TeacherShareResponse,
} from "./classroomClient";

const starting: TeacherShareResponse = { state: "starting" };
const STARTING_POLL_MS = 900;
const READY_POLL_MS = 10_000;

export function useTeacherShare(token: string | undefined) {
  const [response, setResponse] = useState(starting);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!token) return;
    const activeToken = token;
    let cancelled = false;
    let poll: number | undefined;
    setResponse(starting);
    async function read(retry: boolean) {
      const value = await requestTeacherShare(activeToken, retry);
      if (cancelled) return;
      setResponse(value);
      const delay =
        value.state === "starting"
          ? STARTING_POLL_MS
          : value.state === "ready"
            ? READY_POLL_MS
            : undefined;
      if (delay !== undefined)
        poll = window.setTimeout(() => void read(false), delay);
    }
    void read(attempt > 0);
    return () => {
      cancelled = true;
      window.clearTimeout(poll);
    };
  }, [token, attempt]);
  return { response, retry: () => setAttempt((value) => value + 1) };
}
