import { useEffect, useState } from "react";
import "./teacherSharePanel.css";

type ShareResponse =
  | {
      state: "starting";
      relay?: boolean;
      progress?: { attempt: number; total: number };
    }
  | { state: "unavailable"; code: string; reason?: string }
  | {
      state: "ready";
      relay?: boolean;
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

function unavailableHelp(code: string, reason?: string): string {
  if (code === "CLASSROOM_FORBIDDEN")
    return "학급 연결이 만료됐어요. 학급을 다시 만들거나 입장해 주세요.";
  if (code === "CLASSROOM_TRANSPORT_FAILED")
    return "교사 앱과 연결하지 못했어요. 앱을 다시 실행해 주세요.";
  switch (reason) {
    case "start":
      return "학생 초대 프로그램을 실행하지 못했어요. 백신이나 보안 프로그램을 확인해 주세요.";
    case "unreachable":
      return "학생 초대 주소는 만들었지만 연결되지 않았어요. 학교 네트워크에서 7844 포트를 막았을 수 있어요.";
    case "closed":
      return "학생 초대 연결이 끊겼어요. 다시 시도해 주세요.";
    default:
      return "학생 초대 주소를 준비하지 못했어요. 인터넷 연결을 확인해 주세요.";
  }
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
            {response.relay && (
              <>
                <p>
                  직접 연결이 어려워 우회 연결로 학생 초대를 제공하고 있어요.
                </p>
                <p>우회 연결에서는 학생 움직임이 어색하게 보일 수 있어요.</p>
              </>
            )}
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
          <>
            <p role="status">
              학생 초대를 준비하고 있어요.
              {response.progress
                ? ` (${response.progress.attempt}/${response.progress.total}번째 연결 시도)`
                : ""}
            </p>
            {response.relay && (
              <p>
                학교 네트워크 직접 연결이 안 되어 우회 연결을 준비하고 있어요.
              </p>
            )}
          </>
        ) : response.state === "unavailable" ? (
          <div>
            <p role="alert">
              {unavailableHelp(response.code, response.reason)}
            </p>
            <p>
              <small>
                오류 코드: {response.code}
                {response.reason ? ` / ${response.reason}` : ""}
              </small>
            </p>
            <button type="button" onClick={onRetry}>
              학생 초대 다시 시도
            </button>
          </div>
        ) : (
          <div>
            <p role="alert">
              초대가 만료되었거나 응답을 확인할 수 없어요. 새 초대를 준비해
              주세요.
            </p>
            <button type="button" onClick={onRetry}>
              새 초대 준비
            </button>
          </div>
        )}
      </section>
    </details>
  );
}
