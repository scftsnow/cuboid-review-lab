import type {
  GridPoint,
  PlacementFailureCode,
} from "../geometry/assemblyPlacement";
import type { WorkshopFace } from "../progress/workshopParts";
import type { FountainBox } from "./fountainDraftStorage";

export type FountainTool = "move" | "draw" | "paint";
export type FountainCorner = { x: -1 | 1; y: -1 | 1; z: -1 | 1 };

type FountainResize = FountainCorner & { pixels: { x: number; y: number } };

export type FountainDrop = {
  origin: GridPoint;
  normal: GridPoint;
};

export type FountainHit = {
  placementId?: string;
  face?: WorkshopFace;
  point?: { x: number; y: number };
  drop?: FountainDrop;
  resize?: FountainResize;
};

export type FountainPointer = {
  phase: "start" | "move" | "end" | "cancel";
  hit: FountainHit | null;
  dx: number;
  dy: number;
  dragged: boolean;
};

export type FountainPreview = {
  box: FountainBox;
  failure: PlacementFailureCode | null;
};

export type FountainBuildView = {
  placements: readonly FountainBox[];
  selectedId: string | null;
  preview: FountainPreview | null;
  tool: FountainTool;
};
