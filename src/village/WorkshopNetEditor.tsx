import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { gradeNet, type NetGradeHintCode } from "../geometry/netGrade";
import type { NetLayout, SolidKind as NetKind } from "../geometry/netLayout";
import NetBoard from "../lesson/NetBoard";
import { renderLessonVisual } from "../lesson/lessonVisual";
import {
  acknowledgeFeedback,
  getExhibit,
  getNotice,
  submit,
} from "../progress/store";

type Props = {
  topicId: "NET-C" | "NET-R";
  onBack: () => void;
  visualTarget?: HTMLElement | null;
  toolTarget?: HTMLElement | null;
};

const HINT_TEXT: Record<NetGradeHintCode, string> = {
  ADD_MISSING_FACE: "빠진 면을 추가하세요.",
  REMOVE_EXTRA_FACE: "필요하지 않은 면을 제거하세요.",
  FIX_FACE_SIZE: "면의 크기를 다시 확인하세요.",
  SEPARATE_OVERLAPPING_FACES: "겹치는 면을 분리하세요.",
  ALIGN_FULL_EDGE: "면이 변 전체로 맞닿게 정렬하세요.",
  CHECK_FOLD_PART: "면이 입체로 접히는지 확인하세요.",
  MATCH_TARGET_DIMENSIONS: "목표 도형의 치수와 맞는지 확인하세요.",
};

const BOARD_NOTICE: Record<string, string> = {
  INVALID_LAYOUT_INPUT: "전개도 치수를 확인하세요.",
  LOCKED_FACE: "고정된 면은 이동할 수 없습니다.",
  NO_FACE_INVENTORY: "사용할 수 있는 면이 없습니다.",
  UNKNOWN_PART_ID: "선택한 부분을 찾을 수 없습니다.",
};

function readExhibit(kind: NetKind): NetLayout | null {
  const stored = getExhibit(kind);
  if (
    !stored ||
    stored.kind !== kind ||
    !Array.isArray(stored.faces) ||
    stored.faces.length === 0
  )
    return null;
  return stored;
}

function hintMessages(hints: readonly { code: NetGradeHintCode }[]): string[] {
  const unique = [...new Set(hints.map((hint) => HINT_TEXT[hint.code]))];
  return unique.length > 0
    ? unique
    : ["전개도가 닫히지 않았습니다. 면 위치를 확인하세요."];
}

export function WorkshopNetEditor({
  topicId,
  onBack,
  visualTarget,
  toolTarget,
}: Props): ReactElement {
  const kind: NetKind = topicId === "NET-C" ? "cube" : "cuboid";
  const quizId = topicId === "NET-C" ? "net-c-full-check" : "net-r-full-check";
  const stepId = topicId === "NET-C" ? "net-c-build" : "net-r-build";
  const [layout, setLayout] = useState<NetLayout | null>(() =>
    readExhibit(kind),
  );
  const [selectedPartId, setSelectedPartId] = useState("");
  const [hints, setHints] = useState<readonly string[]>([]);
  const [feedback, setFeedback] = useState("");
  const [saved, setSaved] = useState(false);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    setLayout(readExhibit(kind));
    setSelectedPartId("");
    setHints([]);
    setFeedback("");
    setSaved(false);
  }, [kind]);

  if (!layout) {
    return (
      <section
        className="workshop-net-editor"
        data-workshop-net-editor=""
        data-topic-id={topicId}
      >
        <p role="alert" data-testid="net-editor-missing">
          저장한 전개도가 없습니다. 먼저 전개도를 완성해 주세요.
        </p>
        <button type="button" data-action="back" onClick={onBack}>
          돌아가기
        </button>
      </section>
    );
  }

  const changeLayout = (next: NetLayout): void => {
    setLayout(next);
    setSaved(false);
    setHints([]);
    setFeedback("");
  };

  const save = (): void => {
    const result = gradeNet(
      layout,
      { kind, sideLengths: layout.sideLengths },
      "complete",
    );
    if (!result.ok || !result.closed) {
      setHints(hintMessages(result.hints));
      setFeedback("");
      setSaved(false);
      return;
    }
    submit({
      topicId,
      stepId,
      quizId,
      correct: true,
      exhibit: { kind, layout },
    });
    acknowledgeFeedback(topicId, quizId);
    const notice = getNotice();
    if (notice) {
      setFeedback(notice);
      setHints([]);
      setSaved(false);
      return;
    }
    setSaved(true);
    setHints([]);
    setFeedback("");
  };

  const boardNotice = (code: string): void => {
    setHints([BOARD_NOTICE[code] ?? "선택한 부분을 확인하세요."]);
    setFeedback("");
  };

  return (
    <section
      className="workshop-net-editor"
      data-workshop-net-editor=""
      data-topic-id={topicId}
      data-celebration={saved ? "complete" : undefined}
    >
      <h2>
        {topicId === "NET-C" ? "정육면체 전개도 수정" : "직육면체 전개도 수정"}
      </h2>
      <p data-testid="net-editor-review">
        저장한 전개도를 다시 열었습니다. 면을 이동하거나 회전해 수정하세요.
      </p>
      {renderLessonVisual(
        <NetBoard
          kind={kind}
          mode="blank"
          sideLengths={layout.sideLengths}
          layout={layout}
          controlTarget={toolTarget ?? controls}
          selectedPartId={selectedPartId}
          onChange={changeLayout}
          onSelect={setSelectedPartId}
          onNotice={boardNotice}
        />,
        visualTarget,
      )}
      <div ref={setControls} />
      {hints.length > 0 && (
        <ul role="alert" data-testid="net-editor-hints">
          {hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
      )}
      {feedback && (
        <p role="alert" data-testid="net-editor-save-error">
          {feedback}
        </p>
      )}
      {saved && (
        <p
          role="status"
          data-testid="net-editor-complete"
          data-celebration="complete"
        >
          전개도 수정을 저장했습니다.
        </p>
      )}
      <div
        className="workshop-net-editor-actions"
        role="group"
        aria-label="전개도 수정 저장"
      >
        <button
          type="button"
          data-action="save-net"
          data-testid="net-editor-save"
          onClick={save}
        >
          전개도 수정 저장
        </button>
        <button type="button" data-action="back" onClick={onBack}>
          돌아가기
        </button>
      </div>
    </section>
  );
}

export default WorkshopNetEditor;
