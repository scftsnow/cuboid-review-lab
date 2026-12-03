import type {
  GridPoint,
  PlacementFailureCode,
} from "../geometry/assemblyPlacement";
import type { WorkshopFace } from "../progress/workshopParts";
import type { FountainBox } from "./fountainDraftStorage";

export type FountainTool = "move" | "draw" | "paint";
export type FountainAxis = "x" | "y" | "z" | "corner";

export type FountainDrop = {
  origin: GridPoint;
  normal: GridPoint;
};

export type FountainHit = {
  placementId?: string;
  face?: WorkshopFace;
  point?: { x: number; y: number };
  drop?: FountainDrop;
  resize?: { axis: FountainAxis; pixels: { x: number; y: number } };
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
