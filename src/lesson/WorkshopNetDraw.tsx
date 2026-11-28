import { useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactElement } from "react";
import { gradeNet } from "../geometry/netGrade";
import type { NetFace, NetLayout } from "../geometry/netLayout";
import { renderLessonVisual } from "./lessonVisual";

type LineStyle = "solid" | "dashed";
type Point = readonly [number, number];
type Rect = { x: number; y: number; w: number; h: number };
type Stroke = { from: string; to: string; style: LineStyle };
// prettier-ignore
type Props={layout:NetLayout;missingFace:NetFace;visualTarget?:HTMLElement|null;toolTarget?:HTMLElement|null;onComplete:(layout:NetLayout)=>void};

// prettier-ignore
function rectOf(face:NetFace):Rect {const swap=face.quarterTurns%2===1;return {x:face.origin.x,y:face.origin.y,w:swap?face.size.height:face.size.width,h:swap?face.size.width:face.size.height};}
// prettier-ignore
function corners(rect:Rect):readonly Point[] {return [[rect.x,rect.y],[rect.x+rect.w,rect.y],[rect.x+rect.w,rect.y+rect.h],[rect.x,rect.y+rect.h]];}
// prettier-ignore
function same(a:Point,b:Point):boolean {return Math.abs(a[0]-b[0])<1e-6&&Math.abs(a[1]-b[1])<1e-6;}
// prettier-ignore
function edgeKey(a:string,b:string):string {return a<b?a+"|"+b:b+"|"+a;}

// prettier-ignore
function expectedStyles(rect:Rect,faces:readonly NetFace[]):LineStyle[] {
  const points=corners(rect),hinges=new Set<number>();
  for(const face of faces){const other=corners(rectOf(face));for(let edge=0;edge<4;edge+=1){
    const start=points[edge],end=points[(edge+1)%4];
    for(let candidate=0;candidate<4;candidate+=1){const from=other[candidate],to=other[(candidate+1)%4];
      if((same(start,from)&&same(end,to))||(same(start,to)&&same(end,from)))hinges.add(edge);}}}
  return [0,1,2,3].map(edge=>hinges.has(edge)?"dashed":"solid");
}

// prettier-ignore
function viewBoxOf(rects:readonly Rect[]):string {
  const minX=Math.min(...rects.map(r=>r.x)),minY=Math.min(...rects.map(r=>r.y));
  const maxX=Math.max(...rects.map(r=>r.x+r.w)),maxY=Math.max(...rects.map(r=>r.y+r.h));
  return [minX-1,minY-1,maxX-minX+2,maxY-minY+2].join(" ");
}

export function WorkshopNetDraw({
  layout,
  missingFace,
  visualTarget,
  toolTarget,
  onComplete,
}: Props): ReactElement {
  const [tool, setTool] = useState<LineStyle>("solid");
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [first, setFirst] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [message, setMessage] = useState("");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const downRef = useRef<Point | null>(null);
  const rect = useMemo(() => rectOf(missingFace), [missingFace]);
  const points = useMemo(() => corners(rect), [rect]);
  const expected = useMemo(
    () => expectedStyles(rect, layout.faces),
    [rect, layout.faces],
  );
  const rects = useMemo(
    () => [...layout.faces.map(rectOf), rect],
    [layout.faces, rect],
  );
  const grid = useMemo(() => {
    const minX = Math.min(...rects.map((r) => r.x)),
      minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.w)),
      maxY = Math.max(...rects.map((r) => r.y + r.h));
    const cells: Point[] = [];
    for (let y = minY; y < maxY; y += 1)
      for (let x = minX; x < maxX; x += 1) cells.push([x, y]);
    return cells;
  }, [rects]);

  function svgPoint(event: { clientX: number; clientY: number }): Point | null {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    const value = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix.inverse(),
    );
    return [value.x, value.y];
  }
  function nearest(point: Point): string | null {
    let best: string | null = null,
      distance = 0.6;
    points.forEach((candidate, index) => {
      const gap = Math.hypot(candidate[0] - point[0], candidate[1] - point[1]);
      if (gap < distance) {
        distance = gap;
        best = String(index);
      }
    });
    return best;
  }
  function addStroke(from: string, to: string, style: LineStyle): void {
    if (from === to) return;
    const key = edgeKey(from, to);
    setStrokes((current) => [
      ...current.filter((stroke) => edgeKey(stroke.from, stroke.to) !== key),
      { from, to, style },
    ]);
    setMessage("");
  }
  function handleDown(
    index: string,
    event: ReactPointerEvent<SVGGElement>,
  ): void {
    const point = svgPoint(event);
    downRef.current = point;
    setDragFrom(index);
    setCursor(point);
  }
  function handleMove(event: ReactPointerEvent<SVGSVGElement>): void {
    if (dragFrom) setCursor(svgPoint(event));
  }
  function handleUp(event: ReactPointerEvent<SVGSVGElement>): void {
    if (!dragFrom) return;
    const point = svgPoint(event),
      start = downRef.current;
    const moved =
      point && start
        ? Math.hypot(point[0] - start[0], point[1] - start[1]) > 0.35
        : false;
    const target = point ? nearest(point) : null;
    if (moved && target && target !== dragFrom)
      addStroke(dragFrom, target, tool);
    else if (!moved) {
      if (first && first !== dragFrom) {
        addStroke(first, dragFrom, tool);
        setFirst(null);
      } else setFirst(first === dragFrom ? null : dragFrom);
    }
    setDragFrom(null);
    setCursor(null);
    downRef.current = null;
  }
  function confirm(): void {
    const complete = expected.every((style, index) => {
      const key = edgeKey(String(index), String((index + 1) % 4));
      return (
        strokes.find((stroke) => edgeKey(stroke.from, stroke.to) === key)
          ?.style === style
      );
    });
    if (!complete || strokes.length !== 4) {
      setMessage("선 종류와 위치를 다시 확인하세요.");
      return;
    }
    const result: NetLayout = {
      ...layout,
      faces: [...layout.faces, missingFace],
    };
    const grade = gradeNet(result, layout, "complete");
    if (!grade.ok || !grade.closed) {
      setMessage("전개도가 닫히지 않아요. 면의 위치를 확인하세요.");
      return;
    }
    setMessage("");
    onComplete(result);
  }

  const dragPoint = dragFrom ? points[Number(dragFrom)] : null;
  // prettier-ignore
  const visual = (
    <svg ref={svgRef} className="net-grid" data-net-draw-grid="" viewBox={viewBoxOf(rects)}
      style={{touchAction:"none"}} onPointerMove={handleMove} onPointerUp={handleUp}>
      {grid.map(([x,y])=><rect key={x+","+y} className="net-cell" data-grid-cell="" x={x+0.05} y={y+0.05} width={0.9} height={0.9}/>)}
      {layout.faces.map(face=>{const other=rectOf(face);return <rect key={face.id} className="net-face-shape" data-face-id={face.id} x={other.x} y={other.y} width={other.w} height={other.h}/>})}
      <rect className="net-face-shape" data-missing-face={missingFace.id} opacity={0.18} x={rect.x} y={rect.y} width={rect.w} height={rect.h}/>
      {expected.map((style,index)=>{const start=points[index],end=points[(index+1)%4],key=edgeKey(String(index),String((index+1)%4));
        const drawn=strokes.find(stroke=>edgeKey(stroke.from,stroke.to)===key);
        return <line key={index} data-net-draw-stroke={style} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]}
          stroke={drawn?(drawn.style==="dashed"?"#b45309":"#1d4ed8"):"#cbd5e1"} strokeWidth={0.08}
          strokeDasharray={drawn?.style==="dashed"?"0.24 0.16":undefined} vectorEffect="non-scaling-stroke" pointerEvents="none"/>})}
      {dragPoint&&cursor?<line data-net-draw-preview={tool} x1={dragPoint[0]} y1={dragPoint[1]} x2={cursor[0]} y2={cursor[1]}
        stroke="#ffcb61" strokeWidth={0.08} strokeDasharray={tool==="dashed"?"0.24 0.16":undefined} vectorEffect="non-scaling-stroke" pointerEvents="none"/>:null}
      {points.map((point,index)=>{const active=first===String(index)||dragFrom===String(index);
        return <g key={index} data-net-draw-point={String(index)} onPointerDown={event=>handleDown(String(index),event)}>
          <circle cx={point[0]} cy={point[1]} r={0.28} fill={active?"#ffc857":"#ffffff"} stroke="#163b57" strokeWidth={0.06} vectorEffect="non-scaling-stroke"/>
        </g>})}
    </svg>
  );
  // prettier-ignore
  const tools = (
    <div className="net-board-actions" role="group" aria-label="선 종류와 전개도 조작">
      <button type="button" data-net-tool="solid" aria-pressed={tool==="solid"} onClick={()=>setTool("solid")}>실선</button>
      <button type="button" data-net-tool="dashed" aria-pressed={tool==="dashed"} onClick={()=>setTool("dashed")}>점선</button>
      <button type="button" data-net-draw-action="undo" disabled={strokes.length===0} onClick={()=>{setStrokes(current=>current.slice(0,-1));setMessage("")}}>되돌리기</button>
      <button type="button" data-net-draw-action="clear" disabled={strokes.length===0} onClick={()=>{setStrokes([]);setFirst(null);setMessage("")}}>지우기</button>
      <button type="button" data-net-draw-action="confirm" onClick={confirm}>확인</button>
      <span role="status" data-net-draw-message="">{message}</span>
    </div>
  );
  return (
    <section className="net-board-root" data-net-draw-workbench="">
      {renderLessonVisual(visual, visualTarget)}
      {renderLessonVisual(tools, toolTarget)}
    </section>
  );
}

export default WorkshopNetDraw;
