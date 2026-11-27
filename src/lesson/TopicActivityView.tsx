import { createElement, type ReactNode } from "react";

// prettier-ignore
export type Notice = { code: string; message: string };
// prettier-ignore
export type TopicStepView = { title: string; heading: string; position: number; total: number; content: ReactNode; feedback: ReactNode; previous?: () => void; next?: () => void };
// prettier-ignore
export function ErrorScreen({ notice, onReturnToMap }: { notice: Notice; onReturnToMap?: () => void }) {
  return createElement("section", { role: "alert", "aria-label": notice.code, "data-code": notice.code },
    createElement("h2", null, "화면을 열 수 없습니다"),
    createElement("p", null, notice.message),
    onReturnToMap ? createElement("button", { type: "button", onClick: onReturnToMap }, "지도로 돌아가기") : null);
}

type Props = {
  topicId: string;
  title: string;
  stepId: string;
  stepLabel: string | null;
  position: number;
  total: number;
  completion: ReactNode;
  status: ReactNode;
  activity: ReactNode;
  feedback: ReactNode;
  previous?: () => void;
  next?: () => void;
  onReturn: () => void;
  renderStep?: (view: TopicStepView) => ReactNode;
};

export function TopicActivityView({
  topicId,
  title,
  stepId,
  stepLabel,
  position,
  total,
  completion,
  status,
  activity,
  feedback,
  previous,
  next,
  onReturn,
  renderStep,
}: Props) {
  return (
    <section aria-label="주제 학습" data-topic={topicId} data-step={stepId}>
      {renderStep ? (
        renderStep({
          title,
          heading: stepLabel ?? title,
          position,
          total,
          content: (
            <>
              {completion}
              {status}
              {activity}
            </>
          ),
          feedback,
          previous,
          next,
        })
      ) : (
        <>
          <header>
            <h2>{title}</h2>
            <p>
              단계 {position} / {total}
              {stepLabel ? `: ${stepLabel}` : ""}
            </p>
          </header>
          {completion}
          {status}
          {feedback}
          {activity}
          <button type="button" onClick={onReturn}>
            지도로 돌아가기
          </button>
        </>
      )}
    </section>
  );
}
