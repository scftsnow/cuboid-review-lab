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
    fixedRotationCenter,
    allowRotation,
    onPick,
    reset,
  }: {
    yaw?: number;
    scale?: number;
    fixedRotationCenter?: boolean;
    allowRotation?: boolean;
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
      fixedRotationCenter,
      allowRotation,
      onPick: (id) => pickRef.current?.(id),
    });
  }, [
    display,
    source,
    pickables,
    yaw,
    scale,
    fixedRotationCenter,
    allowRotation,
    reset,
  ]);
}
