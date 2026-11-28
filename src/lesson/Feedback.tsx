import { useEffect, useState, type ReactElement } from "react";

export type QuizFeedbackResult = {
  quizId: string;
  correct: boolean;
  hints: string[];
  displayLines?: string[];
  exhibitUpdated?: boolean;
};

export type FeedbackProps = {
  quizId?: string | null;
  result?: QuizFeedbackResult | null;
  acknowledged?: boolean | null;
  canRetry?: boolean | null;
  onRetry?: ((quizId: string) => void) | null;
  onAcknowledge?: ((quizId: string) => void) | null;
  onContinue?: ((quizId: string) => void) | null;
  continueLabelKo?: string;
  explanationKo?: string;
  onReturnToMap?: (() => void) | null;
};

const CORRECT_EXPLANATIONS: Readonly<Record<string, string>> = {
  "solid-classify-check":
    "직육면체는 직사각형 면이 여섯 개이고, 정육면체의 여섯 면은 모두 같은 정사각형이에요.",
  "solid-count-check": "직육면체는 면 6개, 모서리 12개, 꼭짓점 8개가 있어요.",
  "sketch-partial-check":
    "앞면의 왼쪽 모서리는 보이므로 실선, 뒤쪽 아래로 이어지는 모서리는 가려지므로 점선이에요.",
  "sketch-full-check":
    "보이는 모서리 아홉 개를 실선으로, 뒤쪽 아래 왼쪽 꼭짓점에 모이는 세 모서리를 점선으로 그렸어요.",
  "faces-base-check":
    "밑면과 마주 보는 면은 다른 밑면이고, 밑면과 모서리로 만나는 네 면은 옆면이에요.",
  "faces-relation-check":
    "마주 보는 면은 평행하고, 이웃한 면은 수직으로 만나요.",
  "net-c-partial-check":
    "정육면체의 면 6개를 접으면 겹치지 않고 정육면체가 닫혀요.",
  "net-c-full-check":
    "면 6개가 모두 제자리에서 접혀 겹치지 않고 정육면체를 만들어요.",
  "net-r-partial-check":
    "직육면체의 면 6개를 접으면 겹치지 않고 직육면체가 닫혀요.",
  "net-r-full-check": "면 6개가 차례대로 접혀 겹치지 않고 직육면체를 만들어요.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isQuizFeedbackResult(value: unknown): value is QuizFeedbackResult {
  if (!isRecord(value)) return false;
  const hints = value.hints;
  return (
    typeof value.quizId === "string" &&
    typeof value.correct === "boolean" &&
    Array.isArray(hints) &&
    hints.every((hint) => typeof hint === "string")
  );
}

function readableLines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (line): line is string =>
      typeof line === "string" && line.trim().length > 0,
  );
}

function correctExplanation(quizId: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(CORRECT_EXPLANATIONS, quizId)) {
    return null;
  }
  return CORRECT_EXPLANATIONS[quizId] ?? null;
}

export function Feedback({
  quizId,
  result,
  acknowledged = false,
  canRetry = true,
  onRetry,
  onAcknowledge,
  onContinue,
  continueLabelKo = "계속",
  explanationKo,
  onReturnToMap,
}: FeedbackProps): ReactElement {
  const [storeRejected, setStoreRejected] = useState(false);

  useEffect(() => {
    setStoreRejected(false);
  }, [quizId, result]);

  const validQuizId =
    typeof quizId === "string" && quizId.trim().length > 0 ? quizId : null;
  if (validQuizId === null) {
    return (
      <section
        role="alert"
        aria-label="문제 ID가 없습니다"
        className="feedback-panel"
      >
        <h2>문제 ID가 없습니다</h2>
        <p>결과를 표시할 수 없습니다. 문제를 다시 열어 주세요.</p>
      </section>
    );
  }
  const activeQuizId: string = validQuizId;

  if (result === null || result === undefined) {
    return (
      <section role="status" aria-label="결과 대기" className="feedback-panel">
        <h2>결과를 기다리는 중입니다</h2>
        <p>조작을 마치면 결과와 힌트가 여기에 표시됩니다.</p>
      </section>
    );
  }

  if (!isQuizFeedbackResult(result) || result.quizId !== validQuizId) {
    return (
      <section
        role="alert"
        aria-label="결과를 표시할 수 없습니다"
        className="feedback-panel"
      >
        <h2>결과를 표시할 수 없습니다</h2>
        <p>문제와 결과가 일치하지 않습니다. 다시 제출해 주세요.</p>
      </section>
    );
  }

  const hints = readableLines(result.hints);
  const displayLines = readableLines(result.displayLines);
  const explanation = result.correct
    ? (explanationKo ?? correctExplanation(activeQuizId))
    : null;
  const retryEnabled = canRetry !== false && typeof onRetry === "function";
  const acknowledgementAvailable = typeof onAcknowledge === "function";

  function acknowledge(): boolean {
    if (acknowledged === true) return true;
    if (!acknowledgementAvailable) return false;
    try {
      const response = onAcknowledge(activeQuizId) as unknown;
      if (response === false || (isRecord(response) && response.ok === false)) {
        setStoreRejected(true);
        return false;
      }
      setStoreRejected(false);
      return true;
    } catch {
      setStoreRejected(true);
      return false;
    }
  }

  function handleRetry(): void {
    setStoreRejected(false);
    if (typeof onRetry === "function") onRetry(activeQuizId);
  }

  function handleContinue(): void {
    if (typeof onContinue !== "function") return;
    if (acknowledge()) onContinue(activeQuizId);
  }

  function handleReturnToMap(): void {
    if (typeof onReturnToMap !== "function") return;
    if (acknowledge()) onReturnToMap();
  }

  const panelClass = result.correct
    ? "feedback-panel feedback-panel--success"
    : "feedback-panel feedback-panel--retry";

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="결과 확인"
      className={panelClass}
    >
      <div className="feedback-outcome">
        <span aria-hidden="true">{result.correct ? "✓" : "✗"}</span>
        <strong>{result.correct ? "정답입니다" : "다시 생각해 보세요"}</strong>
      </div>
      {explanation !== null ? (
        <p className="feedback-explanation" style={{ textAlign: "center" }}>
          {explanation}
        </p>
      ) : null}
      {hints.length > 0 ? (
        <ul aria-label="수정 힌트">
          {hints.map((hint, index) => (
            <li key={index + ":" + hint}>{hint}</li>
          ))}
        </ul>
      ) : null}
      {displayLines.length > 0 ? (
        <ul aria-label="전시 안내">
          {displayLines.map((line, index) => (
            <li key={index + ":" + line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {result.exhibitUpdated === true ? (
        <p>완성한 전개도를 저장했어요.</p>
      ) : null}
      {acknowledged === true ? (
        <p role="status" aria-label="확인됨">
          확인됨 결과입니다.
        </p>
      ) : null}
      {storeRejected ? (
        <p role="alert" aria-label="저장 실패">
          확인을 저장하지 못했습니다. 결과 화면을 유지합니다. 다시 시도해
          주세요.
        </p>
      ) : null}
      <div role="group" aria-label="결과 조작">
        {typeof onRetry === "function" ? (
          <button type="button" disabled={!retryEnabled} onClick={handleRetry}>
            다시 하기
          </button>
        ) : null}
        {typeof onContinue === "function" ? (
          <button
            type="button"
            disabled={!acknowledgementAvailable}
            onClick={handleContinue}
          >
            {continueLabelKo}
          </button>
        ) : null}
        {typeof onReturnToMap === "function" ? (
          <button
            type="button"
            disabled={!acknowledgementAvailable}
            onClick={handleReturnToMap}
          >
            목록
          </button>
        ) : null}
      </div>
    </section>
  );
}
export default Feedback;
