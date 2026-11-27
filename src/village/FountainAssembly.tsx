import { useState, type ReactElement } from "react";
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
  const assembly = useFountainAssembly({
    parts: boxes,
    session,
    onRegistered: onClose,
  });
  const selected = boxes.find(({ id }) => id === assembly.selectedPartId);
  const noBoxesLeft = assembly.usedPartIds.size === boxes.length;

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
            onCellIntent={assembly.placeAt}
          />
        </div>
        <div className="fountain-assembly__tools">
          <p className="fountain-assembly__status" role="status">
            {assembly.placementError ??
              (selected
                ? "바닥이나 다른 박스의 면을 누르면 바로 놓여요."
                : noBoxesLeft
                  ? "가진 박스를 모두 놓았어요."
                  : "먼저 놓을 박스를 고르세요.")}
          </p>
          <div
            className="fountain-assembly__parts"
            role="group"
            aria-label="놓을 박스 선택"
          >
            {boxes.map((part, index) => {
              const used = assembly.usedPartIds.has(part.id);
              return (
                <button
                  key={part.id}
                  type="button"
                  className="fountain-assembly__part"
                  data-testid="fountain-part"
                  data-part-id={part.id}
                  aria-pressed={assembly.selectedPartId === part.id}
                  disabled={used || assembly.isRegistering}
                  onClick={() => assembly.selectPart(part.id)}
                >
                  박스 {index + 1}
                  <small>{used ? "배치됨" : partSize(part)}</small>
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
          {assembly.registrationMessage && (
            <p
              className="fountain-assembly__error"
              data-testid="fountain-error"
              role="alert"
            >
              {assembly.registrationMessage}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
