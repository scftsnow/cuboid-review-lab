import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { BoxDimensions, WorkshopFaces } from "../progress/workshopParts";
import type { WorkshopFaceEditor } from "./WorkshopFaceEditor";
import {
  attachWorkshopPartEditorPointer,
  type PartEditMode,
} from "./workshopPartEditorPointer";
import { createWorkshopPartPreview } from "./workshopPartPreview";
import type { VillageWorld } from "./villageScene";

const DEFAULT_PEN_COLOR = "#243c36";

type ToolbarProps = ComponentProps<typeof WorkshopFaceEditor>;

export function useWorkshopPartEditor(
  model: VillageWorld["model"],
  dimensions: BoxDimensions,
  initialFaces: WorkshopFaces = {},
) {
  const [faces, setFaces] = useState(initialFaces);
  const [mode, setMode] = useState<PartEditMode>("rotate");
  const [color, setColor] = useState(DEFAULT_PEN_COLOR);
  const [past, setPast] = useState<WorkshopFaces[]>([]);
  const [future, setFuture] = useState<WorkshopFaces[]>([]);
  const latest = useRef({ mode, color, faces });
  const pastSnapshots = useRef<WorkshopFaces[]>([]);
  const futureSnapshots = useRef<WorkshopFaces[]>([]);
  const preview = useRef<ReturnType<typeof createWorkshopPartPreview> | null>(
    null,
  );

  function applyFaces(next: WorkshopFaces): void {
    latest.current.faces = next;
    setFaces(next);
    preview.current?.updateFaces(next);
  }

  function commit(next: WorkshopFaces): void {
    pastSnapshots.current = [...pastSnapshots.current, latest.current.faces];
    futureSnapshots.current = [];
    setPast(pastSnapshots.current);
    setFuture([]);
    applyFaces(next);
  }

  function replaceFaces(next: WorkshopFaces): void {
    pastSnapshots.current = [];
    futureSnapshots.current = [];
    setPast([]);
    setFuture([]);
    applyFaces(next);
  }

  function undo(): void {
    const previous = pastSnapshots.current[pastSnapshots.current.length - 1];
    if (!previous) return;
    futureSnapshots.current = [
      latest.current.faces,
      ...futureSnapshots.current,
    ];
    pastSnapshots.current = pastSnapshots.current.slice(0, -1);
    setPast(pastSnapshots.current);
    setFuture(futureSnapshots.current);
    applyFaces(previous);
  }

  function redo(): void {
    const [next, ...remaining] = futureSnapshots.current;
    if (!next) return;
    pastSnapshots.current = [...pastSnapshots.current, latest.current.faces];
    futureSnapshots.current = remaining;
    setPast(pastSnapshots.current);
    setFuture(remaining);
    applyFaces(next);
  }

  function changeMode(next: PartEditMode): void {
    latest.current.mode = next;
    setMode(next);
  }

  function changeColor(next: string): void {
    latest.current.color = next;
    setColor(next);
  }

  useEffect(() => {
    const partPreview = createWorkshopPartPreview(
      dimensions,
      latest.current.faces,
    );
    preview.current = partPreview;
    model.show({
      source: partPreview.source,
      pickables: [],
      onPick: () => undefined,
      attachPointer: ({ element, camera, rotate }) =>
        attachWorkshopPartEditorPointer({
          element,
          camera,
          rotate,
          mesh: partPreview.mesh,
          read: () => ({ ...latest.current }),
          onPreview: (next) => partPreview.updateFaces(next),
          onCommit: commit,
        }),
    });
    return () => {
      model.clear();
      partPreview.dispose();
      preview.current = null;
    };
  }, [model, dimensions]);

  const toolbar: ToolbarProps = {
    mode,
    color,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    onModeChange: changeMode,
    onColorChange: changeColor,
    onUndo: undo,
    onRedo: redo,
  };

  return { faces, replaceFaces, toolbar };
}
