import { useEffect, useState } from "react";
import "./teacherSharePanel.css";

type ShareResponse =
  | { state: "starting" }
  | { state: "unavailable"; code: string }
  | {
      state: "ready";
      studentUrl: string;
      qrDataUrl: string;
      expiresAt: string | number;
    };

type TeacherSharePanelProps = {
  response: ShareResponse;
  onRetry: () => void;
};

const MAX_TIMEOUT_MS = 2_147_000_000;

function expiryTime(value: string | number): number {
  return typeof value === "number" ? value : Date.parse(value);
}

export function TeacherSharePanel({
  response,
  onRetry,
}: TeacherSharePanelProps) {
  const [now, setNow] = useState(() => Date.now());
  const [copyState, setCopyState] = useState<{
    invitationKey: string;
    status: "copied" | "failed";
  } | null>(null);

  const expiresAt =
    response.state === "ready" ? expiryTime(response.expiresAt) : Number.NaN;
  const ready =
    response.state === "ready" &&
    Number.isFinite(expiresAt) &&
    expiresAt > now &&
    response.studentUrl.length > 0 &&
    response.qrDataUrl.length > 0;

  const studentUrl = response.state === "ready" ? response.studentUrl : "";
  const qrDataUrl = response.state === "ready" ? response.qrDataUrl : "";
  const invitationKey =
    response.state === "ready"
      ? JSON.stringify([
          response.studentUrl,
          response.qrDataUrl,
          response.expiresAt,
        ])
      : "";

  useEffect(() => {
    setCopyState(null);
    setNow(Date.now());
  }, [expiresAt, qrDataUrl, response.state, studentUrl]);

  useEffect(() => {
    if (!ready) return;
    const refreshTime = () => setNow(Date.now());
    const delay = Math.max(0, expiresAt - Date.now());
    const timer = window.setTimeout(
      refreshTime,
      Math.min(delay, MAX_TIMEOUT_MS),
    );
    window.addEventListener("focus", refreshTime);
    document.addEventListener("visibilitychange", refreshTime);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refreshTime);
      document.removeEventListener("visibilitychange", refreshTime);
    };
  }, [expiresAt, now, ready]);

  async function copyInvite(): Promise<void> {
    if (response.state !== "ready") return;
    const currentExpiry = expiryTime(response.expiresAt);
    if (
      !Number.isFinite(currentExpiry) ||
      currentExpiry <= Date.now() ||
      response.studentUrl.length === 0 ||
      response.qrDataUrl.length === 0
    ) {
      setNow(Date.now());
      return;
    }
    try {
      await navigator.clipboard.writeText(response.studentUrl);
      setCopyState({ invitationKey, status: "copied" });
    } catch {
      setCopyState({ invitationKey, status: "failed" });
    }
  }

  return (
    <details className="teacher-share-dock" open>
      <summary>
        학생 초대{response.state === "starting" ? " · 준비 중" : ""}
      </summary>
      <section className="teacher-share-panel" aria-label="학생 초대">
        {ready && response.state === "ready" ? (
          <div>
            <img src={response.qrDataUrl} alt="학생 입장 QR 코드" />
            <p>
              <a href={response.studentUrl}>{response.studentUrl}</a>
            </p>
            <p>만료 시각: {new Date(expiresAt).toLocaleString()}</p>
            <button type="button" onClick={copyInvite}>
              초대 링크 복사
            </button>
            {copyState?.invitationKey === invitationKey &&
              copyState.status === "copied" && (
                <p role="status">초대 링크를 복사했어요.</p>
              )}
            {copyState?.invitationKey === invitationKey &&
              copyState.status === "failed" && (
                <p role="alert">
                  링크를 복사하지 못했어요. 링크를 직접 선택해 복사해 주세요.
                </p>
              )}
          </div>
        ) : response.state === "starting" ? (
          <p role="status">학생 초대를 준비하고 있어요.</p>
        ) : response.state === "unavailable" ? (
          <div>
            <p role="alert">
              학생 초대를 사용할 수 없어요. 인터넷 연결을 확인해 주세요.
            </p>
            <button type="button" onClick={onRetry}>
              학생 초대 다시 시도
            </button>
          </div>
        ) : (
          <p role="alert">
            초대가 만료되었거나 응답을 확인할 수 없어요. 새 초대를 준비해
            주세요.
          </p>
        )}
      </section>
    </details>
  );
}
