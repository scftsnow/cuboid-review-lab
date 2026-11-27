import { useEffect, useState } from "react";
import {
  SketchBoardCanvas,
  type SketchBoardCanvasProps,
} from "../lesson/SketchBoardCanvas";
import { SOLID_FACE_OPACITY, SOLID_PART_COLORS } from "../scene/solidScene";
import type { VillageWorld } from "./villageScene";
import type { WorkshopSketchView } from "./workshopSketchExercises";

type DiagramProps = Omit<
  SketchBoardCanvasProps,
  "positions" | "viewId" | "children" | "edgeColor" | "onWorkbench"
> & {
  model: VillageWorld["model"];
  view: WorkshopSketchView;
};

export function WorkshopSketchDiagram({ model, view, ...props }: DiagramProps) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (node) return model.anchorOverlay(node);
  }, [model, node]);

  return (
    <div className="workshop-sketch-diagram" ref={setNode}>
      <SketchBoardCanvas
        {...props}
        onWorkbench
        edgeColor={SOLID_PART_COLORS.edge}
        positions={view.positions}
        viewId={view.id}
      >
        <g aria-hidden="true" pointerEvents="none">
          {view.polygons.map(({ id, points }) => (
            <polygon
              key={id}
              data-sketch-face={id}
              points={points}
              fill={SOLID_PART_COLORS.face}
              fillOpacity={SOLID_FACE_OPACITY}
            />
          ))}
        </g>
      </SketchBoardCanvas>
    </div>
  );
}
