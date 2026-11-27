import { useRef, useState } from "react";
import { registerClassroomWork } from "../classroom/classroomClient";
import type { ClassroomSession } from "../classroom/classroomContract";
import type {
  ClassroomWorkPartSnapshot,
  ClassroomWorkRegistration,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import {
  canPlacePlacement,
  removeLastPlacement,
  rotatedSize,
  type GridBounds,
  type GridPoint,
  type PlacementFailureCode,
  type PlacementInput,
  type PlacedPart,
  type QuarterTurn,
} from "../geometry/assemblyPlacement";
import type { WorkshopPart } from "../progress/workshopParts";
import type {
  FountainCellIntent,
  FountainGhostStateWrapper,
} from "./FountainAssemblyCanvas";
import { FOUNTAIN_GRID } from "./fountainAssemblyScene";

type UseFountainAssemblyInput = {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  onRegistered?: (response: ClassroomWorkSummary) => void;
};

const BOUNDS: GridBounds = {
  min: { ...FOUNTAIN_GRID.min },
  max: { ...FOUNTAIN_GRID.max },
};

const PLACEMENT_MESSAGE: Record<PlacementFailureCode, string> = {
  INVALID_INPUT: "놓을 수 없는 위치예요.",
  OUT_OF_BOUNDS: "분수대 범위를 벗어났어요.",
  OVERLAP: "이미 놓인 박스와 겹쳐요.",
  NO_CONTACT: "바닥이나 다른 박스의 면에 붙여 주세요.",
};

function originFromIntent(
  intent: FountainCellIntent,
  size: { width: number; height: number; depth: number },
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

export function useFountainAssembly({
  parts,
  session,
  onRegistered,
}: UseFountainAssemblyInput) {
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [rotation, setRotation] = useState<QuarterTurn>(0);
  const [ghost, setGhost] = useState<FountainGhostStateWrapper | null>(null);
  const [placements, setPlacements] = useState<readonly PlacedPart[]>([]);
  const [title, setTitleValue] = useState("");
  const [registrationError, setRegistrationError] = useState<string | null>(
    null,
  );
  const [isRegistering, setIsRegistering] = useState(false);
  const targetRef = useRef<FountainCellIntent | null>(null);
  const placementSerial = useRef(1);
  const usedPartIds = new Set(placements.map(({ partId }) => partId));

  const selectedPart = parts.find((part) => part.id === selectedPartId) ?? null;
  const previewMessage = ghost
    ? ghost.result.ok
      ? "이 위치에 놓을 수 있어요."
      : PLACEMENT_MESSAGE[ghost.result.code]
    : selectedPart
      ? "박스를 놓을 바닥이나 면을 눌러 주세요."
      : parts.length === 0
        ? "획득한 박스가 없어요."
        : "먼저 박스를 선택해 주세요.";
  const registrationMessage =
    registrationError === "FOUNTAIN_TITLE_REQUIRED"
      ? "작품 이름을 입력해 주세요."
      : registrationError === "FOUNTAIN_PLACEMENTS_REQUIRED"
        ? "배치한 박스가 없어요. 박스를 놓은 뒤 등록할 수 있어요."
        : registrationError;

  function cancelPreview(): void {
    targetRef.current = null;
    setGhost(null);
  }

  function placementFor(
    intent: FountainCellIntent,
    nextRotation: QuarterTurn,
    part: WorkshopPart,
  ): PlacementInput | null {
    const footprint = rotatedSize(part.dimensions, nextRotation);
    if (footprint === null) return null;
    return {
      placementId: part.id + ":" + placementSerial.current,
      partId: part.id,
      size: { ...part.dimensions },
      origin: originFromIntent(intent, footprint),
      rotation: nextRotation,
    };
  }

  function previewAt(intent: FountainCellIntent): void {
    if (!selectedPart) return;
    const placement = placementFor(intent, rotation, selectedPart);
    if (placement === null) return;
    targetRef.current = intent;
    setGhost({
      placement,
      result: canPlacePlacement(placement, placements, BOUNDS),
    });
  }

  function selectPart(partId: string): void {
    if (usedPartIds.has(partId)) return;
    setSelectedPartId(partId);
    setRotation(0);
    cancelPreview();
  }

  function rotate(): void {
    const next = ((rotation + 1) % 4) as QuarterTurn;
    setRotation(next);
    if (!targetRef.current || !selectedPart) return;
    const placement = placementFor(targetRef.current, next, selectedPart);
    if (placement === null) return;
    setGhost({
      placement,
      result: canPlacePlacement(placement, placements, BOUNDS),
    });
  }

  function confirmPlacement(): void {
    const result = ghost?.result;
    if (!result?.ok || usedPartIds.has(result.placement.partId)) return;
    setPlacements((current) =>
      current.some(({ partId }) => partId === result.placement.partId)
        ? current
        : [...current, result.placement],
    );
    placementSerial.current += 1;
    setSelectedPartId(null);
    setRotation(0);
    cancelPreview();
  }

  function undoPlacement(): void {
    setPlacements((current) => removeLastPlacement(current));
    cancelPreview();
  }

  function setTitle(value: string): void {
    setTitleValue(value);
    setRegistrationError(null);
  }

  function register(): void {
    if (isRegistering) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length === 0) {
      setRegistrationError("FOUNTAIN_TITLE_REQUIRED");
      return;
    }
    if (placements.length === 0) {
      setRegistrationError("FOUNTAIN_PLACEMENTS_REQUIRED");
      return;
    }
    const usedPartIds = new Set(placements.map((item) => item.partId));
    const request: ClassroomWorkRegistration = {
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
    setIsRegistering(true);
    void registerClassroomWork(session.token, request)
      .then((response) => {
        onRegistered?.(response);
      })
      .catch((error: unknown) => {
        setRegistrationError(
          error instanceof Error && error.message.length > 0
            ? error.message
            : "학급에 등록하지 못했어요. 제목과 작품을 유지했으니 다시 시도해 주세요.",
        );
      })
      .finally(() => {
        setIsRegistering(false);
      });
  }

  return {
    selectedPartId,
    rotation,
    ghost,
    placements,
    usedPartIds,
    title,
    registrationError,
    registrationMessage,
    previewMessage,
    isRegistering,
    selectPart,
    previewAt,
    rotate,
    confirmPlacement,
    cancelPreview,
    undoPlacement,
    setTitle,
    register,
  };
}
