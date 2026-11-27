import { useEffect, useRef } from "react";
import type { Object3D, Scene } from "three";
import type { StudyDisplay } from "./studyDisplay";

export function useStudyDisplay(
  display: StudyDisplay | undefined,
  source: Scene | null,
  pickables: readonly Object3D[],
  {
    yaw,
    scale,
    onPick,
    reset,
  }: {
    yaw?: number;
    scale?: number;
    onPick?: (id: string | null) => void;
    reset?: number;
  } = {},
) {
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!display || !source) return;
    return display.show({
      source,
      pickables,
      yaw,
      scale,
      onPick: (id) => pickRef.current?.(id),
    });
  }, [display, source, pickables, yaw, scale, reset]);
}
