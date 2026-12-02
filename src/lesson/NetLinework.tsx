import { useId } from "react";
import { validateNetLayout, type NetLayout } from "../geometry/netLayout";
import { rectOf, type Point2, type Rect } from "../geometry/netLayoutGeometry";
import "./netBoard.css";

const edgeId = (faceId: string, index: number) => `${faceId}:edge:${index}`;
type LineMask = {
  bounds: Rect;
  segments: readonly { from: Point2; to: Point2 }[];
};

function NetLineMask({ id, bounds, segments }: LineMask & { id: string }) {
  const area = {
    x: bounds.left - 1,
    y: bounds.top - 1,
    width: bounds.width + 2,
    height: bounds.height + 2,
  };
  return (
    <defs>
      <mask id={id} maskUnits="userSpaceOnUse" {...area}>
        <rect {...area} fill="white" />
        {segments.map(({ from, to }, index) => (
          <line
            key={index}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="black"
            strokeWidth={4}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </mask>
    </defs>
  );
}

export function NetLinework({
  layout,
  highlighted,
  attachmentGuides,
  hideUnder,
}: {
  layout: NetLayout;
  highlighted?: ReadonlySet<string>;
  attachmentGuides?: readonly string[];
  hideUnder?: LineMask;
}) {
  const maskId = useId();
  const attachmentGuideIds = new Set(attachmentGuides ?? []);
  const hinges = validateNetLayout(layout, "partial").sharedEdges;
  const foldIds = new Set(hinges.map(({ a }) => edgeId(a.faceId, a.edgeIndex)));
  const mates = new Set(hinges.map(({ b }) => edgeId(b.faceId, b.edgeIndex)));
  return (
    <>
      {hideUnder ? <NetLineMask id={maskId} {...hideUnder} /> : null}
      <g
        className="net-linework"
        mask={hideUnder ? `url(#${maskId})` : undefined}
        pointerEvents="none"
      >
        {layout.faces.flatMap((face) => {
          const rect = rectOf(face);
          if (!rect) return [];
          const corners = [
            [rect.left, rect.top],
            [rect.right, rect.top],
            [rect.right, rect.bottom],
            [rect.left, rect.bottom],
          ];
          return corners.map(([x, y], index) => {
            const id = edgeId(face.id, index);
            if (mates.has(id)) return null;
            const [nextX, nextY] = corners[(index + 1) % 4];
            const isAttachmentGuide = attachmentGuideIds.has(id);
            return (
              <line
                key={id}
                data-net-line={
                  isAttachmentGuide
                    ? "attachment"
                    : foldIds.has(id)
                      ? "fold"
                      : "outline"
                }
                data-highlighted-2d={highlighted?.has(id) ? "" : undefined}
                x1={x}
                y1={y}
                x2={nextX}
                y2={nextY}
                strokeDasharray={isAttachmentGuide ? "5 3" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            );
          });
        })}
      </g>
    </>
  );
}
