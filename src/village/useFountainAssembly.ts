import { useState } from "react";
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

function candidateFor(
  intent: FountainCellIntent,
  part: WorkshopPart,
  rotation: QuarterTurn,
  placementId: string,
): PlacementInput | null {
  const footprint = rotatedSize(part.dimensions, rotation);
  if (footprint === null) return null;
  return {
    placementId,
    partId: part.id,
    size: { ...part.dimensions },
    origin: originFromIntent(intent, footprint),
    rotation,
  };
}

function snapshotFrom(part: WorkshopPart): ClassroomWorkPartSnapshot {
  return {
    id: part.id,
    dimensions: { ...part.dimensions },
    ...(part.faces ? { faces: { ...part.faces } } : {}),
  };
}

export function useFountainAssembly({
  parts,
  session,
  onRegistered,
}: UseFountainAssemblyInput) {
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [rotation, setRotation] = useState<QuarterTurn>(0);
  const [pendingIntent, setPendingIntent] = useState<FountainCellIntent | null>(
    null,
  );
  const [ghost, setGhost] = useState<FountainGhostStateWrapper | null>(null);
  const [placements, setPlacements] = useState<readonly PlacedPart[]>([]);
  const [title, setTitleValue] = useState("");
  const [registrationError, setRegistrationError] = useState<string | null>(
    null,
  );
  const [isRegistering, setIsRegistering] = useState(false);

  const selectedPart = parts.find((part) => part.id === selectedPartId) ?? null;
  const usedPartIds = new Set(placements.map(({ partId }) => partId));
  const registrationMessage =
    registrationError === "FOUNTAIN_TITLE_REQUIRED"
      ? "작품 이름을 입력해 주세요."
      : registrationError === "FOUNTAIN_PLACEMENTS_REQUIRED"
        ? "배치한 박스가 없어요. 박스를 놓은 뒤 등록할 수 있어요."
        : registrationError;
  const placementError =
    ghost !== null && !ghost.result.ok
      ? PLACEMENT_MESSAGE[ghost.result.code]
      : null;

  function previewAt(intent: FountainCellIntent): void {
    if (!selectedPart || isRegistering) return;
    setPendingIntent(intent);
    const placementId =
      ghost !== null && ghost.placement.partId === selectedPart.id
        ? ghost.placement.placementId
        : crypto.randomUUID();
    const placement = candidateFor(intent, selectedPart, rotation, placementId);
    if (placement === null) {
      setGhost(null);
      return;
    }
    setGhost({
      placement,
      result: canPlacePlacement(placement, placements, BOUNDS),
    });
  }

  function rotate(): void {
    if (!selectedPart || isRegistering) return;
    const next = ((rotation + 1) % 4) as QuarterTurn;
    setRotation(next);
    if (pendingIntent === null) {
      setGhost(null);
      return;
    }
    const placementId =
      ghost !== null && ghost.placement.partId === selectedPart.id
        ? ghost.placement.placementId
        : crypto.randomUUID();
    const placement = candidateFor(
      pendingIntent,
      selectedPart,
      next,
      placementId,
    );
    if (placement === null) {
      setGhost(null);
      return;
    }
    setGhost({
      placement,
      result: canPlacePlacement(placement, placements, BOUNDS),
    });
  }

  function confirmPlacement(): void {
    if (ghost === null || !ghost.result.ok || isRegistering) return;
    const placement = ghost.result.placement;
    setPlacements((current) => [...current, placement]);
    setGhost(null);
    setPendingIntent(null);
  }

  function cancelPreview(): void {
    setGhost(null);
    setPendingIntent(null);
  }

  function selectPart(partId: string): void {
    setSelectedPartId(partId);
    setRotation(0);
    setGhost(null);
    setPendingIntent(null);
  }

  function undoPlacement(): void {
    setPlacements((current) => removeLastPlacement(current));
    setGhost(null);
    setPendingIntent(null);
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
    title,
    registrationError,
    isRegistering,
    selectPart,
    previewAt,
    rotate,
    confirmPlacement,
    cancelPreview,
    undoPlacement,
    setTitle,
    register,
    usedPartIds,
    placementError,
    registrationMessage,
    placeAt: previewAt,
  };
}
