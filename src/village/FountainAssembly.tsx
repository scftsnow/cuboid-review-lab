import {
  createElement,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import { registerClassroomWork } from "../classroom/classroomClient";
import type {
  ClassroomWorkPartSnapshot,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import {
  canPlacePlacement,
  removeLastPlacement,
  type GridBounds,
  type GridPoint,
  type PlacementFailureCode,
  type PlacementInput,
  type PlacementSize,
  type PlacedPart,
  type QuarterTurn,
} from "../geometry/assemblyPlacement";
import type { WorkshopPart } from "../progress/workshopParts";
import {
  FountainAssemblyCanvas,
  type FountainCellIntent,
  type FountainGhostStateWrapper,
} from "./FountainAssemblyCanvas";
import { FOUNTAIN_GRID } from "./fountainAssemblyScene";
import "./fountainAssembly.css";

type ClassroomWorkRegisterResponse = ClassroomWorkSummary;
type ButtonOptions = {
  className?: string;
  disabled?: boolean;
  partId?: string;
  pressed?: boolean;
};

export type FountainAssemblyProps = {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  onClose: () => void;
  onRegistered?: (response: ClassroomWorkRegisterResponse) => void;
};

const BOUNDS: GridBounds = {
  min: { ...FOUNTAIN_GRID.min },
  max: { ...FOUNTAIN_GRID.max },
};

const PLACEMENT_MESSAGE: Record<PlacementFailureCode, string> = {
  INVALID_INPUT: "놓을 수 없는 위치예요.",
  OUT_OF_BOUNDS: "분수대 범위를 벗어났어요.",
  OVERLAP: "이미 놓인 파츠와 겹쳐요.",
  NO_CONTACT: "바닥이나 다른 파츠의 면에 붙여 주세요.",
};

// prettier-ignore
function button(id: string, label: ReactNode, onClick: () => void, options: ButtonOptions = {}): ReactElement {
  return createElement("button", {
    type: "button", className: options.className ?? "fountain-assembly__control",
    "data-testid": "fountain-" + id,
    ...(options.partId ? { "data-part-id": options.partId } : {}),
    ...(options.pressed === undefined ? {} : { "aria-pressed": options.pressed }),
    disabled: options.disabled ?? false, onClick,
  }, label);
}

function partLabel(part: WorkshopPart): string {
  const { width, height, depth } = part.dimensions;
  return "파츠 " + width + "×" + height + "×" + depth;
}

function rotatedSize(
  size: PlacementSize,
  rotation: QuarterTurn,
): PlacementSize {
  if (rotation === 1 || rotation === 3) {
    return { width: size.depth, height: size.height, depth: size.width };
  }
  return { ...size };
}

function originFromIntent(
  intent: FountainCellIntent,
  size: PlacementSize,
): GridPoint {
  const origin = { x: intent.x, y: intent.y, z: intent.z };
  if (intent.face === "west") origin.x -= size.width - 1;
  if (intent.face === "south") origin.z -= size.depth - 1;
  if (intent.face === "bottom") origin.y -= size.height - 1;
  return origin;
}

function snapshotFrom(part: WorkshopPart): ClassroomWorkPartSnapshot {
  return {
    id: part.id,
    dimensions: { ...part.dimensions },
    ...(part.faces ? { faces: part.faces } : {}),
  };
}

export function FountainAssembly({
  parts,
  session,
  onClose,
  onRegistered,
}: FountainAssemblyProps): ReactElement {
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [rotation, setRotation] = useState<QuarterTurn>(0);
  const [target, setTarget] = useState<FountainCellIntent | null>(null);
  const [ghost, setGhost] = useState<FountainGhostStateWrapper | null>(null);
  const [placements, setPlacements] = useState<readonly PlacedPart[]>([]);
  const [title, setTitle] = useState("");
  const [registrationError, setRegistrationError] = useState<string | null>(
    null,
  );
  const [placementSerial, setPlacementSerial] = useState(1);

  const selectedPart = parts.find((part) => part.id === selectedPartId) ?? null;
  const previewState = ghost ? (ghost.result.ok ? "valid" : "invalid") : null;
  const placementMessage = ghost
    ? ghost.result.ok
      ? "이 위치에 놓을 수 있어요."
      : PLACEMENT_MESSAGE[ghost.result.code]
    : selectedPart
      ? "파츠를 놓을 바닥이나 면을 눌러 주세요."
      : parts.length === 0
        ? "획득한 파츠가 없어요."
        : "먼저 파츠를 선택해 주세요.";
  const registrationMessage =
    registrationError === "FOUNTAIN_TITLE_REQUIRED"
      ? "작품 이름을 입력해 주세요."
      : registrationError;

  function previewAt(intent: FountainCellIntent, nextRotation: QuarterTurn) {
    if (!selectedPart) return;
    const size = rotatedSize(selectedPart.dimensions, nextRotation);
    const placement: PlacementInput = {
      placementId: selectedPart.id + ":" + placementSerial,
      partId: selectedPart.id,
      size,
      origin: originFromIntent(intent, size),
      rotation: nextRotation,
    };
    setTarget(intent);
    setGhost({
      placement,
      result: canPlacePlacement(placement, placements, BOUNDS),
    });
  }

  function cancelPreview(): void {
    setTarget(null);
    setGhost(null);
  }

  function rotate(): void {
    const next = ((rotation + 1) % 4) as QuarterTurn;
    setRotation(next);
    if (target && selectedPart) previewAt(target, next);
  }

  function confirmPlacement(): void {
    if (!ghost?.result.ok || !selectedPart) return;
    const accepted = ghost.result.placement;
    setPlacements((current) => [...current, accepted]);
    setPlacementSerial((current) => current + 1);
    cancelPreview();
  }

  function undoPlacement(): void {
    setPlacements((current) => removeLastPlacement(current));
    cancelPreview();
  }

  function register(): void {
    if (placements.length === 0) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length === 0) {
      setRegistrationError("FOUNTAIN_TITLE_REQUIRED");
      return;
    }
    const usedPartIds = new Set(placements.map((item) => item.partId));
    const request = {
      title: cleanTitle,
      parts: parts.filter((part) => usedPartIds.has(part.id)).map(snapshotFrom),
      placements: placements.map((item) => ({
        id: item.placementId,
        partId: item.partId,
        position: { ...item.origin },
        rotation: item.rotation,
      })),
    };
    setRegistrationError(null);
    void registerClassroomWork(session.token, request)
      .then((response) => {
        onRegistered?.(response);
        onClose();
      })
      .catch((error: unknown) => {
        setRegistrationError(
          error instanceof Error && error.message.length > 0
            ? error.message
            : "학급에 등록하지 못했어요. 제목과 작품을 유지했으니 다시 시도해 주세요.",
        );
      });
  }

  // prettier-ignore
  {
  const canvasProps = { mode: "assembly" as const, parts, placements, ghost, onCellIntent: (intent: FountainCellIntent) => previewAt(intent, rotation) };
  const previewProps = { className: "fountain-assembly__preview", "data-state": previewState ?? "invalid", "data-testid": "fountain-preview" };
  const stage = createElement("div", { className: "fountain-assembly__stage", "data-testid": "fountain-stage" }, createElement(FountainAssemblyCanvas, canvasProps), ghost ? createElement("div", previewProps, placementMessage) : null);
  const partButtons = parts.length === 0 ? [createElement("p", { role: "status" }, "획득한 파츠가 없어요.")] : parts.map((part) => button("part", partLabel(part), () => { setSelectedPartId(part.id); setRotation(0); cancelPreview(); }, { className: "fountain-assembly__part", partId: part.id, pressed: selectedPartId === part.id }));
  const controls = [["rotate", "회전", !selectedPart, rotate], ["confirm", "놓기", !ghost?.result.ok, confirmPlacement], ["cancel", "취소", !ghost, cancelPreview], ["undo", "마지막 놓기 취소", placements.length === 0, undoPlacement], ["close", "조립 닫기", false, onClose]] as const;
  const controlsRow = createElement("div", { className: "fountain-assembly__controls" }, createElement("output", { "data-testid": "fountain-rotation" }, rotation * 90 + "°"), ...controls.map(([id, label, disabled, onClick]) => button(id, label, onClick, { disabled })));
  const titleInput = createElement("label", null, "작품 이름", createElement("input", { className: "fountain-assembly__name", "data-testid": "fountain-title", value: title, placeholder: "작품 이름을 입력하세요", onChange: (event) => { setTitle(event.target.value); setRegistrationError(null); } }));
  const sectionProps = { className: "fountain-assembly", "aria-label": "분수대 파츠 조립", "data-testid": "fountain-assembly", "data-placement-count": placements.length, "data-preview-state": previewState ?? "none" };
  return createElement("section", sectionProps, stage, createElement("div", { className: "fountain-assembly__parts", role: "group", "aria-label": "획득한 파츠 선택" }, ...partButtons), controlsRow, createElement("p", { className: "fountain-assembly__status", role: "status" }, placementMessage), titleInput, button("register", "학급에 등록", register, { className: "fountain-assembly__register", disabled: placements.length === 0 }), placements.length === 0 ? createElement("p", { className: "fountain-assembly__status", role: "status" }, "배치한 파츠가 없어요. 파츠를 놓은 뒤 등록할 수 있어요.") : null, registrationMessage ? createElement("p", { className: "fountain-assembly__error", "data-testid": "fountain-error", role: "alert" }, registrationMessage) : null);
}
}
