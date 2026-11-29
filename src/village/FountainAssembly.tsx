import { useEffect, useRef, useState, type ReactElement } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import type { WorkshopPart } from "../progress/workshopParts";
import { FountainAssemblyCanvas } from "./FountainAssemblyCanvas";
import { FountainPartEditor } from "./FountainPartEditor";
import { useFountainAssembly } from "./useFountainAssembly";
import "./fountainAssembly.css";
import "./fountainBuilder.css";

export type FountainAssemblyProps = {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  onClose: () => void;
};

function partSize(part: WorkshopPart): string {
  const { width, height, depth } = part.dimensions;
  return [width, height, depth].join("×");
}

export function FountainAssembly({
  parts,
  session,
  onClose,
}: FountainAssemblyProps): ReactElement {
  const [boxes, setBoxes] = useState(parts);
  const [editing, setEditing] = useState(false);
  const commitOnNextGhost = useRef(false);
  const assembly = useFountainAssembly({
    parts: boxes,
    session,
    onRegistered: onClose,
  });

  useEffect(() => {
    if (!commitOnNextGhost.current || assembly.ghost === null) return;
    commitOnNextGhost.current = false;
    if (assembly.ghost.result.ok) assembly.confirmPlacement();
  }, [assembly.confirmPlacement, assembly.ghost]);

  const selected = boxes.find(({ id }) => id === assembly.selectedPartId);
  const feedback = assembly.placementError ?? assembly.registrationMessage;

  function closeBoxEditor() {
    setBoxes(readWorkshopRewardLedger(session.id).parts);
    setEditing(false);
  }

  if (editing && selected)
    return <FountainPartEditor parts={[selected]} onClose={closeBoxEditor} />;

  return (
    <section
      className="fountain-assembly"
      aria-label="분수대 박스 조립"
      data-testid="fountain-assembly"
      data-placement-count={assembly.placements.length}
    >
      <header className="fountain-assembly__header">
        <h2>작품 만들기</h2>
        <button
          type="button"
          className="fountain-assembly__control"
          aria-label="조립 닫기"
          disabled={assembly.isRegistering}
          onClick={onClose}
        >
          닫기
        </button>
      </header>
      <div className="fountain-assembly__workspace">
        <div className="fountain-assembly__stage" data-testid="fountain-stage">
          <FountainAssemblyCanvas
            mode="assembly"
            parts={boxes}
            placements={assembly.placements}
            ghost={assembly.ghost}
            onHoverCellIntent={(intent) => {
              commitOnNextGhost.current = false;
              assembly.previewAt(intent);
            }}
            onCellIntent={(intent) => {
              if (!assembly.selectedPartId || assembly.isRegistering) return;
              commitOnNextGhost.current = true;
              assembly.previewAt(intent);
            }}
          />
        </div>
        <div className="fountain-assembly__tools">
          <p className="fountain-assembly__status" role="status">
            {boxes.length === 0
              ? "가진 박스가 없어요."
              : selected
                ? "바닥이나 박스 면을 한 번 누르면 바로 놓여요. 회전으로 방향을 바꿀 수 있어요."
                : "먼저 놓을 박스를 고르세요."}
          </p>
          <div
            className="fountain-assembly__parts"
            role="group"
            aria-label="놓을 박스 선택"
          >
            {boxes.map((part, index) => {
              return (
                <button
                  key={part.id}
                  type="button"
                  className="fountain-assembly__part"
                  data-testid="fountain-part"
                  data-part-id={part.id}
                  aria-pressed={assembly.selectedPartId === part.id}
                  disabled={assembly.isRegistering}
                  onClick={() => assembly.selectPart(part.id)}
                >
                  박스 {index + 1}
                  <small>{partSize(part)}</small>
                </button>
              );
            })}
          </div>
          <div className="fountain-assembly__controls">
            <button
              type="button"
              className="fountain-assembly__control"
              data-testid="fountain-rotate"
              disabled={!selected || assembly.isRegistering}
              onClick={assembly.rotate}
            >
              회전{" "}
              <span data-testid="fountain-rotation">
                {assembly.rotation * 90}°
              </span>
            </button>
            <button
              type="button"
              className="fountain-assembly__control"
              disabled={!assembly.ghost?.result.ok || assembly.isRegistering}
              onClick={assembly.confirmPlacement}
            >
              놓기
            </button>
            <button
              type="button"
              className="fountain-assembly__control"
              disabled={assembly.ghost === null || assembly.isRegistering}
              onClick={() => {
                commitOnNextGhost.current = false;
                assembly.cancelPreview();
              }}
            >
              취소
            </button>
            <button
              type="button"
              className="fountain-assembly__control"
              disabled={!selected || assembly.isRegistering}
              onClick={() => setEditing(true)}
            >
              박스 꾸미기
            </button>
            <button
              type="button"
              className="fountain-assembly__control"
              data-testid="fountain-undo"
              disabled={
                assembly.placements.length === 0 || assembly.isRegistering
              }
              onClick={assembly.undoPlacement}
            >
              되돌리기
            </button>
          </div>
          <form
            className="fountain-assembly__register-row"
            onSubmit={(event) => {
              event.preventDefault();
              assembly.register();
            }}
          >
            <label>
              작품 이름
              <input
                className="fountain-assembly__name"
                data-testid="fountain-title"
                value={assembly.title}
                onChange={(event) => assembly.setTitle(event.target.value)}
              />
            </label>
            <button
              type="submit"
              className="fountain-assembly__register"
              data-testid="fountain-register"
              disabled={
                assembly.placements.length === 0 || assembly.isRegistering
              }
            >
              학급에 등록
            </button>
          </form>
          {feedback && (
            <p
              className="fountain-assembly__error"
              data-testid="fountain-error"
              role="alert"
            >
              {feedback}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
