import { useState, type ReactElement } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import type { ClassroomWorkSummary } from "../classroom/classroomWorkContract";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import type { WorkshopPart } from "../progress/workshopParts";
import { FountainAssemblyCanvas } from "./FountainAssemblyCanvas";
import { FountainBoxPicker } from "./FountainBoxPicker";
import { FountainPartEditor } from "./FountainPartEditor";
import { useFountainAssembly } from "./useFountainAssembly";
import "./fountainAssembly.css";
import "./fountainBuilder.css";

export type FountainAssemblyProps = {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  onClose: () => void;
  onRegistered: (work: ClassroomWorkSummary) => void;
};

function placementInstruction(
  assembly: ReturnType<typeof useFountainAssembly>,
): string {
  if (assembly.overCapacity)
    return "등록하려면 가진 박스 수만큼 배치를 줄여 주세요.";
  if (assembly.remaining === 0)
    return "박스를 모두 사용했어요. 되돌리면 다시 쓸 수 있어요.";
  if (assembly.isCopying)
    return "복사본을 놓을 위치를 누르세요. 박스 1개를 사용해요.";
  if (assembly.selectedPlaced)
    return "같은 박스를 더 놓으려면 박스 복사를 누르세요.";
  return assembly.selectedPartId
    ? "바닥이나 박스 면을 누르면 바로 놓여요."
    : "먼저 놓을 박스를 고르세요.";
}

export function FountainAssembly({
  parts,
  session,
  onClose,
  onRegistered,
}: FountainAssemblyProps): ReactElement {
  const [boxes, setBoxes] = useState(parts);
  const [editing, setEditing] = useState(false);
  const assembly = useFountainAssembly({
    parts: boxes,
    session,
    onRegistered,
  });

  const selected = boxes.find(({ id }) => id === assembly.selectedPartId);
  const feedback = assembly.placementError ?? assembly.registrationMessage;

  function closeBoxEditor() {
    setBoxes(readWorkshopRewardLedger(session.id).parts);
    setEditing(false);
  }

  function closeAssembly() {
    if (
      assembly.draftSaved ||
      window.confirm("작업을 임시 저장하지 못했어요. 그래도 나갈까요?")
    )
      onClose();
  }

  if (editing && selected)
    return (
      <FountainPartEditor
        parts={[selected]}
        onClose={closeBoxEditor}
        saveAndCloseLabel="저장하고 조립으로"
      />
    );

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
          onClick={closeAssembly}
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
            onHoverCellIntent={assembly.previewAt}
            onCellIntent={assembly.placeAt}
          />
        </div>
        <div className="fountain-assembly__tools">
          <div className="fountain-assembly__status" role="status">
            <strong data-testid="fountain-budget">
              {assembly.placements.length}/{boxes.length}개 사용 ·{" "}
              {assembly.remaining}개 남음
            </strong>
            <p>
              {boxes.length === 0
                ? "가진 박스가 없어요."
                : placementInstruction(assembly)}
            </p>
          </div>
          <FountainBoxPicker
            parts={boxes}
            selectedId={assembly.selectedPartId}
            placedPartIds={assembly.usedPartIds}
            disabled={assembly.isRegistering}
            onSelect={assembly.selectPart}
          />
          <div className="fountain-assembly__controls">
            {selected && (
              <>
                {assembly.selectedPlaced && (
                  <button
                    type="button"
                    className="fountain-assembly__control"
                    disabled={!assembly.canCopy}
                    onClick={assembly.toggleCopy}
                  >
                    {assembly.isCopying ? "복사 취소" : "박스 복사"}
                  </button>
                )}
                <button
                  type="button"
                  className="fountain-assembly__control"
                  data-testid="fountain-rotate"
                  disabled={!assembly.canPlace}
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
                  disabled={assembly.isRegistering}
                  onClick={() => setEditing(true)}
                >
                  박스 꾸미기
                </button>
              </>
            )}
            {assembly.placements.length > 0 && (
              <button
                type="button"
                className="fountain-assembly__control"
                data-testid="fountain-undo"
                disabled={assembly.isRegistering}
                onClick={assembly.undoPlacement}
              >
                되돌리기
              </button>
            )}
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
                disabled={assembly.isRegistering}
                onChange={(event) => assembly.setTitle(event.target.value)}
              />
            </label>
            <button
              type="submit"
              className="fountain-assembly__register"
              data-testid="fountain-register"
              disabled={
                assembly.placements.length === 0 ||
                assembly.overCapacity ||
                assembly.isRegistering
              }
            >
              {assembly.isRegistering ? "등록 중…" : "학급에 등록"}
            </button>
          </form>
          {!assembly.draftSaved && (
            <p className="fountain-assembly__error" role="alert">
              이 기기에 작업을 임시 저장하지 못했어요.
            </p>
          )}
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
