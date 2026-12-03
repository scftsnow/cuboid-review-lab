import { useState } from "react";
import {
  publishStudentProgress,
  registerClassroomWork,
} from "../classroom/classroomClient";
import { readStudentWorkshopProgress } from "../classroom/studentWorkshopProgress";
import type { ClassroomSession } from "../classroom/classroomContract";
import type {
  ClassroomWorkPartSnapshot,
  ClassroomWorkRegistration,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import {
  removeLastPlacement,
  type PlacementFailureCode,
  type QuarterTurn,
} from "../geometry/assemblyPlacement";
import type { WorkshopPart } from "../progress/workshopParts";
import type {
  FountainCellIntent,
  FountainGhostStateWrapper,
} from "./fountainAssemblyScene";
import {
  readFountainDraft,
  writeFountainDraft,
  type FountainDraft,
} from "./fountainDraftStorage";
import { previewFountainPlacement } from "./fountainPlacement";

type UseFountainAssemblyInput = {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  onRegistered?: (response: ClassroomWorkSummary) => void;
};

const PLACEMENT_MESSAGE: Record<PlacementFailureCode, string> = {
  INVALID_INPUT: "놓을 수 없는 위치예요.",
  OUT_OF_BOUNDS: "분수대 범위를 벗어났어요.",
  OVERLAP: "이미 놓인 박스와 겹쳐요.",
  NO_CONTACT: "바닥이나 다른 박스의 면에 붙여 주세요.",
};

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
  const [isCopying, setIsCopying] = useState(false);
  const [rotation, setRotation] = useState<QuarterTurn>(0);
  const [pendingIntent, setPendingIntent] = useState<FountainCellIntent | null>(
    null,
  );
  const [ghost, setGhost] = useState<FountainGhostStateWrapper | null>(null);
  const [draft, setDraft] = useState(() => readFountainDraft(session.id));
  const [draftSaved, setDraftSaved] = useState(true);
  const [registrationError, setRegistrationError] = useState<string | null>(
    null,
  );
  const [isRegistering, setIsRegistering] = useState(false);

  const { title, placements } = draft;
  const selectedPart = parts.find((part) => part.id === selectedPartId) ?? null;
  const usedPartIds = new Set(placements.map(({ partId }) => partId));
  const selectedPlaced =
    selectedPart !== null && usedPartIds.has(selectedPart.id);
  const remaining = Math.max(0, parts.length - placements.length);
  const overCapacity = placements.length > parts.length;
  const canAdd = remaining > 0 && !isRegistering;
  const canCopy = selectedPlaced && canAdd;
  const canPlace =
    selectedPart !== null && canAdd && (!selectedPlaced || isCopying);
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

  function saveDraft(next: FountainDraft): void {
    setDraft(next);
    setDraftSaved(writeFountainDraft(session.id, next));
  }

  function clearPreview(): void {
    setGhost(null);
    setPendingIntent(null);
  }

  function evaluate(
    intent: FountainCellIntent,
    rotation: QuarterTurn,
  ): FountainGhostStateWrapper | null {
    if (!selectedPart) return null;
    const placementId = ghost?.placement.placementId ?? crypto.randomUUID();
    return previewFountainPlacement(
      intent,
      selectedPart,
      rotation,
      placementId,
      placements,
    );
  }

  function previewAt(intent: FountainCellIntent): void {
    if (!canPlace) return;
    setPendingIntent(intent);
    setGhost(evaluate(intent, rotation));
  }

  function placeAt(intent: FountainCellIntent): void {
    if (!canPlace) return;
    const candidate = evaluate(intent, rotation);
    if (candidate?.result.ok) {
      saveDraft({
        title,
        placements: [...placements, candidate.result.placement],
      });
      setIsCopying(false);
      clearPreview();
    } else {
      setGhost(candidate);
      setPendingIntent(intent);
    }
  }

  function rotate(): void {
    if (!canPlace) return;
    const next = ((rotation + 1) % 4) as QuarterTurn;
    setRotation(next);
    setGhost(pendingIntent ? evaluate(pendingIntent, next) : null);
  }

  function selectPart(partId: string): void {
    setSelectedPartId(partId);
    setIsCopying(false);
    setRotation(0);
    clearPreview();
  }

  function toggleCopy(): void {
    if (!canCopy) return;
    setIsCopying(!isCopying);
    clearPreview();
  }

  function undoPlacement(): void {
    saveDraft({ title, placements: removeLastPlacement(placements) });
    setIsCopying(false);
    clearPreview();
  }

  function setTitle(value: string): void {
    saveDraft({ title: value, placements });
    setRegistrationError(null);
  }

  function register(): void {
    if (isRegistering || overCapacity) return;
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
    void publishStudentProgress(
      session.token,
      readStudentWorkshopProgress(session.id),
    )
      .then(() => registerClassroomWork(session.token, request))
      .then((response) => {
        writeFountainDraft(session.id);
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
    selectedPlaced,
    usedPartIds,
    remaining,
    overCapacity,
    isCopying,
    canCopy,
    canPlace,
    rotation,
    ghost,
    placements,
    title,
    draftSaved,
    isRegistering,
    selectPart,
    toggleCopy,
    previewAt,
    rotate,
    undoPlacement,
    setTitle,
    register,
    placementError,
    registrationMessage,
    placeAt,
  };
}
