import { useRef, useState } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import type {
  ClassroomWorkDetail,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import {
  DEFAULT_WORKSHOP_STROKE_WIDTH,
  type WorkshopPart,
} from "../progress/workshopParts";
import {
  readFountainDraft,
  writeFountainDraft,
  type FountainDraft,
} from "./fountainDraftStorage";
import {
  copyFountainBox,
  newFountainBox,
  removeFountainBox,
  replaceFountainBox,
} from "./fountainEditActions";
import type { FountainPreview, FountainTool } from "./fountainInteraction";
import { useFountainGestures } from "./useFountainGestures";
import { publishFountainWork } from "./fountainWorkSubmission";

export function useFountainAssembly({
  parts,
  session,
  work,
  onRegistered,
}: {
  parts: readonly WorkshopPart[];
  session: ClassroomSession;
  work?: ClassroomWorkDetail;
  onRegistered: (response: ClassroomWorkSummary) => void;
}) {
  const [draft, setDraft] = useState<FountainDraft>(() => {
    const saved = readFountainDraft(session.id, work);
    const byId = new Map(parts.map((part) => [part.id, part.faces]));
    return {
      ...saved,
      placements: saved.placements.map((box) =>
        box.faces || work ? box : { ...box, faces: byId.get(box.partId) },
      ),
    };
  });
  const undoStack = useRef<FountainDraft["placements"][]>([]);
  const redoStack = useRef<FountainDraft["placements"][]>([]);
  const [tool, setTool] = useState<FountainTool>("move");
  const [color, setColor] = useState("#d1495b");
  const [strokeWidth, setStrokeWidth] = useState(DEFAULT_WORKSHOP_STROKE_WIDTH);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<FountainPreview | null>(null);
  const [draftSaved, setDraftSaved] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const { title, placements } = draft;
  const selected = placements.find(
    ({ placementId }) => placementId === selectedId,
  );
  const budget = parts.length;

  function save(next: FountainDraft) {
    setDraft(next);
    setDraftSaved(writeFountainDraft(session.id, next, work?.workId));
  }

  function commit(next: FountainDraft["placements"]) {
    undoStack.current.push(placements);
    redoStack.current = [];
    save({ title, placements: next });
    setMessage(null);
  }

  const gestures = useFountainGestures({
    placements,
    pending,
    tool,
    color,
    strokeWidth,
    isRegistering,
    commit,
    select: setSelectedId,
    placed: (id) => {
      setPending(null);
      setSelectedId(id);
    },
    setMessage,
  });

  function chooseTool(next: FountainTool) {
    setTool(next);
    setPending(null);
    gestures.clear();
    setMessage(null);
  }

  function startPlacement(preview: FountainPreview) {
    chooseTool("move");
    setPending(preview);
    setSelectedId(null);
  }

  function copy() {
    if (!selected || placements.length >= budget || pending || isRegistering)
      return;
    startPlacement(copyFountainBox(selected, placements));
  }

  function add() {
    if (placements.length >= budget) return;
    const part =
      parts.find(({ id }) => !placements.some(({ partId }) => partId === id)) ??
      parts[0];
    if (!part) return;
    startPlacement(newFountainBox(part, placements));
  }

  function moveHistory(redo: boolean) {
    const source = redo ? redoStack : undoStack;
    const target = redo ? undoStack : redoStack;
    const next = source.current.pop();
    if (!next) return;
    target.current.push(placements);
    save({ title, placements: next });
    setPending(null);
    gestures.clear();
    setMessage(null);
  }

  function remove() {
    if (!selected || isRegistering) return;
    const next = removeFountainBox(placements, selected.placementId);
    if (!next) {
      setMessage("연결된 박스를 먼저 옮기거나 지워 주세요.");
      return;
    }
    gestures.clear();
    setSelectedId(null);
    commit(next);
  }

  async function register() {
    if (isRegistering || !placements.length || placements.length > budget)
      return;
    if (!title.trim()) {
      setMessage("작품 이름을 입력해 주세요.");
      return;
    }
    setIsRegistering(true);
    setMessage(null);
    try {
      const sourceParts = [
        ...parts,
        ...(work?.parts ?? []).filter(
          (part) => !parts.some(({ id }) => part.id === id),
        ),
      ];
      const response = await publishFountainWork(
        session,
        draft,
        sourceParts,
        work?.workId,
      );
      writeFountainDraft(session.id, undefined, work?.workId);
      onRegistered(response);
    } catch {
      setMessage("작품을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setIsRegistering(false);
    }
  }

  return {
    build: {
      placements: gestures.drawing
        ? replaceFountainBox(placements, gestures.drawing)
        : placements,
      selectedId,
      preview: gestures.preview ?? pending,
      tool,
    },
    placementCount: placements.length,
    budget,
    pending: !!pending,
    tool,
    color,
    strokeWidth,
    title,
    selected,
    draftSaved,
    message,
    isRegistering,
    canUndo: undoStack.current.length > 0,
    canRedo: redoStack.current.length > 0,
    add,
    copy,
    chooseTool,
    setColor,
    setStrokeWidth,
    gesture: gestures.gesture,
    remove,
    moveHistory,
    register,
    setTitle: (title: string) => save({ title, placements }),
  };
}
