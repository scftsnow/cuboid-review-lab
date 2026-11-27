import { type ReactElement } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import type { ClassroomWorkSummary } from "../classroom/classroomWorkContract";
import type { WorkshopPart } from "../progress/workshopParts";
import { FountainAssemblyCanvas } from "./FountainAssemblyCanvas";
import { useFountainAssembly } from "./useFountainAssembly";
import "./fountainAssembly.css";

type ClassroomWorkRegisterResponse = ClassroomWorkSummary;

type ControlButtonProps = {
  id: string;
  label: string;
  disabled: boolean;
  onClick: () => void;
  className?: string;
};

export type FountainAssemblyProps = {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  onClose: () => void;
  onRegistered?: (response: ClassroomWorkRegisterResponse) => void;
};

function partLabel(part: WorkshopPart): string {
  const { width, height, depth } = part.dimensions;
  return "박스 " + width + "×" + height + "×" + depth;
}

function ControlButton({
  id,
  label,
  disabled,
  onClick,
  className = "fountain-assembly__control",
}: ControlButtonProps): ReactElement {
  return (
    <button
      type="button"
      className={className}
      data-testid={"fountain-" + id}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

export function FountainAssembly({
  parts,
  session,
  onClose,
  onRegistered,
}: FountainAssemblyProps): ReactElement {
  const assembly = useFountainAssembly({
    parts,
    session,
    onRegistered: (response) => {
      onRegistered?.(response);
      onClose();
    },
  });
  const previewState = assembly.ghost
    ? assembly.ghost.result.ok
      ? "valid"
      : "invalid"
    : "none";

  return (
    <section
      className="fountain-assembly"
      aria-label="분수대 박스 조립"
      data-testid="fountain-assembly"
      data-placement-count={assembly.placements.length}
      data-preview-state={previewState}
    >
      <div className="fountain-assembly__stage" data-testid="fountain-stage">
        <FountainAssemblyCanvas
          mode="assembly"
          parts={parts}
          placements={assembly.placements}
          ghost={assembly.ghost}
          onCellIntent={assembly.previewAt}
        />
        {assembly.ghost ? (
          <div
            className="fountain-assembly__preview"
            data-state={previewState}
            data-testid="fountain-preview"
          >
            {assembly.previewMessage}
          </div>
        ) : null}
      </div>
      <div
        className="fountain-assembly__parts"
        role="group"
        aria-label="획득한 박스 선택"
      >
        {parts.length === 0 ? (
          <p role="status">획득한 박스가 없어요.</p>
        ) : (
          parts.map((part) => (
            <button
              key={part.id}
              type="button"
              className="fountain-assembly__part"
              data-testid="fountain-part"
              data-part-id={part.id}
              aria-pressed={assembly.selectedPartId === part.id}
              disabled={assembly.usedPartIds.has(part.id)}
              onClick={() => assembly.selectPart(part.id)}
            >
              {partLabel(part)}
              {assembly.usedPartIds.has(part.id) ? " · 배치됨" : ""}
            </button>
          ))
        )}
      </div>
      <div className="fountain-assembly__controls">
        <output data-testid="fountain-rotation">
          {assembly.rotation * 90}°
        </output>
        <ControlButton
          id="rotate"
          label="회전"
          disabled={assembly.selectedPartId === null}
          onClick={assembly.rotate}
        />
        <ControlButton
          id="confirm"
          label="놓기"
          disabled={assembly.ghost?.result.ok !== true}
          onClick={assembly.confirmPlacement}
        />
        <ControlButton
          id="cancel"
          label="취소"
          disabled={assembly.ghost === null}
          onClick={assembly.cancelPreview}
        />
        <ControlButton
          id="undo"
          label="마지막 놓기 취소"
          disabled={assembly.placements.length === 0}
          onClick={assembly.undoPlacement}
        />
        <ControlButton
          id="close"
          label="조립 닫기"
          disabled={false}
          onClick={onClose}
        />
      </div>
      <p className="fountain-assembly__status" role="status">
        {assembly.previewMessage}
      </p>
      <label>
        작품 이름
        <input
          className="fountain-assembly__name"
          data-testid="fountain-title"
          value={assembly.title}
          placeholder="작품 이름을 입력하세요"
          onChange={(event) => assembly.setTitle(event.target.value)}
        />
      </label>
      <ControlButton
        id="register"
        label="학급에 등록"
        className="fountain-assembly__register"
        disabled={assembly.placements.length === 0 || assembly.isRegistering}
        onClick={assembly.register}
      />
      {assembly.placements.length === 0 ? (
        <p className="fountain-assembly__status" role="status">
          배치한 박스가 없어요. 박스를 놓은 뒤 등록할 수 있어요.
        </p>
      ) : null}
      {assembly.registrationMessage === null ? null : (
        <p
          className="fountain-assembly__error"
          data-testid="fountain-error"
          role="alert"
        >
          {assembly.registrationMessage}
        </p>
      )}
    </section>
  );
}
