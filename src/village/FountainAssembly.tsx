import type { ClassroomSession } from "../classroom/classroomContract";
import type {
  ClassroomWorkDetail,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import type { WorkshopPart } from "../progress/workshopParts";
import { FountainAssemblyCanvas } from "./FountainAssemblyCanvas";
import { FountainBrushControls } from "./FountainBrushControls";
import { useFountainAssembly } from "./useFountainAssembly";
import "./fountainAssembly.css";
import "./fountainBuilder.css";

const TOOLS = [
  ["move", "위치/크기"],
  ["draw", "그리기"],
  ["paint", "색칠"],
] as const;

export function FountainAssembly({
  parts,
  session,
  work,
  onClose,
  onRegistered,
}: {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  work?: ClassroomWorkDetail;
  onClose: () => void;
  onRegistered: (work: ClassroomWorkSummary) => void;
}) {
  const editor = useFountainAssembly({ parts, session, work, onRegistered });
  const { placementCount, budget, isRegistering } = editor;
  const instruction = editor.pending
    ? "박스를 놓을 위치로 드래그하세요."
    : {
        move: placementCount
          ? "박스를 끌어 옮기세요. 파란 꼭짓점을 끄는 방향으로 가로·세로·높이 중 하나가 바뀌어요. 두 손가락으로 화면을 확대하거나 축소할 수 있어요."
          : "박스 추가를 누른 뒤 놓을 위치로 끌어 옮기세요.",
        draw: "색상을 고른 뒤 박스 면 위를 손가락으로 끌어 선을 그리세요.",
        paint: "색상을 고른 뒤 원하는 박스 면을 눌러 색을 칠하세요.",
      }[editor.tool];

  function close() {
    if (
      editor.draftSaved ||
      window.confirm("임시 저장하지 못했어요. 그래도 닫을까요?")
    )
      onClose();
  }

  return (
    <section
      className="fountain-assembly"
      aria-label="분수대 박스 조립"
      data-testid="fountain-assembly"
      data-placement-count={placementCount}
    >
      <header className="fountain-assembly__header">
        <h2>{work ? "작품 수정" : "작품 만들기"}</h2>
        <button
          type="button"
          className="fountain-assembly__control"
          aria-label="조립 닫기"
          onClick={close}
          disabled={isRegistering}
        >
          닫기
        </button>
      </header>
      <div className="fountain-assembly__workspace">
        <div className="fountain-assembly__stage" data-testid="fountain-stage">
          <FountainAssemblyCanvas
            mode="assembly"
            build={editor.build}
            pending={editor.pending}
            onGesture={editor.gesture}
          />
        </div>
        <div className="fountain-assembly__tools">
          <div
            className={`fountain-assembly__controls${editor.tool === "move" ? " fountain-assembly__controls--three" : ""}`}
            aria-label="박스 조작"
            role="group"
          >
            <button
              type="button"
              className="fountain-assembly__control"
              onClick={
                editor.pending ? () => editor.chooseTool("move") : editor.add
              }
              disabled={
                (!editor.pending && placementCount >= budget) || isRegistering
              }
            >
              {editor.pending ? "추가 취소" : "박스 추가"}
            </button>
            <button
              type="button"
              className="fountain-assembly__control"
              onClick={editor.remove}
              disabled={!editor.selected || isRegistering}
            >
              박스 삭제
            </button>
            {editor.tool === "move" && (
              <button
                type="button"
                className="fountain-assembly__control"
                onClick={editor.copy}
                disabled={
                  !editor.selected ||
                  placementCount >= budget ||
                  isRegistering ||
                  editor.pending
                }
              >
                박스 복사
              </button>
            )}
          </div>
          <div
            className="fountain-assembly__controls fountain-assembly__controls--three"
            aria-label="작품 도구"
            role="group"
          >
            {TOOLS.map(([tool, label]) => (
              <button
                key={tool}
                type="button"
                className="fountain-assembly__control"
                aria-pressed={editor.tool === tool}
                disabled={isRegistering || editor.pending}
                onClick={() => editor.chooseTool(tool)}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            className="fountain-assembly__controls"
            aria-label="작업 기록"
            role="group"
          >
            <button
              type="button"
              className="fountain-assembly__control"
              data-testid="fountain-undo"
              disabled={!editor.canUndo || isRegistering}
              onClick={() => editor.moveHistory(false)}
            >
              실행 취소
            </button>
            <button
              type="button"
              className="fountain-assembly__control"
              disabled={!editor.canRedo || isRegistering}
              onClick={() => editor.moveHistory(true)}
            >
              다시 실행
            </button>
          </div>
          {editor.tool !== "move" && (
            <FountainBrushControls
              color={editor.color}
              strokeWidth={editor.strokeWidth}
              showStrokeWidth={editor.tool === "draw"}
              disabled={isRegistering}
              onColorChange={editor.setColor}
              onStrokeWidthChange={editor.setStrokeWidth}
            />
          )}
          <div className="fountain-assembly__status" role="status">
            <strong data-testid="fountain-budget">
              {placementCount}/{budget}개 사용
            </strong>
            <p data-testid="fountain-tool-instruction">{instruction}</p>
          </div>
          <form
            className="fountain-assembly__register-row"
            onSubmit={(event) => {
              event.preventDefault();
              void editor.register();
            }}
          >
            <label>
              작품 이름
              <input
                className="fountain-assembly__name"
                data-testid="fountain-title"
                value={editor.title}
                disabled={isRegistering}
                onChange={(event) => editor.setTitle(event.currentTarget.value)}
              />
            </label>
            <button
              type="submit"
              className="fountain-assembly__register"
              data-testid="fountain-register"
              disabled={
                !placementCount ||
                placementCount > budget ||
                isRegistering ||
                editor.pending
              }
            >
              {isRegistering ? "저장 중…" : work ? "수정 저장" : "학급에 등록"}
            </button>
          </form>
          {!editor.draftSaved && (
            <p className="fountain-assembly__error" role="alert">
              이 기기에 임시 저장하지 못했어요.
            </p>
          )}
          {editor.message && (
            <p className="fountain-assembly__error" role="alert">
              {editor.message}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
