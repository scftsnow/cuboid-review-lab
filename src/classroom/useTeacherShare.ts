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
    let cancelled = false;
    setResponse(starting);
    void requestTeacherShare(token).then((value) => {
      if (!cancelled) setResponse(value);
    });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);
  return { response, retry: () => setAttempt((value) => value + 1) };
}
