import { useEffect, useState } from "react";
import {
  requestTeacherShare,
  type TeacherShareResponse,
} from "./classroomClient";

const starting: TeacherShareResponse = { state: "starting" };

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
      if (value.state === "starting")
        poll = window.setTimeout(() => void read(false), 900);
    }
    void read(attempt > 0);
    return () => {
      cancelled = true;
      window.clearTimeout(poll);
    };
  }, [token, attempt]);
  return { response, retry: () => setAttempt((value) => value + 1) };
}
