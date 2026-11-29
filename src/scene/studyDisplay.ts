import type { Camera, Object3D, Scene } from "three";

export type StudyModel = {
  source: Scene;
  pickables: readonly Object3D[];
  canPick?: (id: string) => boolean;
  onPick: (id: string | null) => void;
  scale?: number;
  yaw?: number;
  attachPointer?: (surface: {
    element: HTMLCanvasElement;
    camera: Camera;
    rotate: (deltaX: number, deltaY: number) => void;
  }) => () => void;
};

export type StudyDisplay = {
  show(model: StudyModel): () => void;
  refreshBounds?: () => void;
  highlight(
    pickables: readonly Object3D[],
    selected: readonly string[],
    colors?: Readonly<Record<string, number>>,
  ): void;
};
