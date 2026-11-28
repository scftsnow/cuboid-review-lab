// prettier-ignore
import {Box3,Color,DoubleSide,GridHelper,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,PlaneGeometry,Raycaster,Scene,Sphere,SRGBColorSpace,Vector2,Vector3,WebGLRenderer} from "three";
// prettier-ignore
import type {ClassroomWorkDetail} from "../classroom/classroomWorkContract";
// prettier-ignore
import {rotatedSize,type PlaceResult,type PlacementInput,type PlacedPart} from "../geometry/assemblyPlacement";
// prettier-ignore
import type {WorkshopFace,WorkshopFaces,WorkshopPart} from "../progress/workshopParts";
// prettier-ignore
import {applyFountainPartPlacement,createFountainPartMesh,FOUNTAIN_PART_SCALE as SCALE,type FountainPartMesh} from "./fountainPartMesh";

// prettier-ignore
export type FountainCellFace = "top"|"bottom"|"north"|"south"|"east"|"west";
// prettier-ignore
export type FountainCellIntent = {x:number;y:number;z:number;face:FountainCellFace};
// prettier-ignore
export type FountainGhostStateWrapper = {placement:PlacementInput;result:PlaceResult};
// prettier-ignore
export type FountainAssemblyView = {parts:readonly WorkshopPart[];placements:readonly PlacedPart[];ghost?:FountainGhostStateWrapper|null};
export type FountainWorkDetail = ClassroomWorkDetail;
// prettier-ignore
export type FountainAssemblySceneHandle = {setAssemblyView:(v:FountainAssemblyView)=>void;showHallWork:(w:FountainWorkDetail|null)=>void;dispose:()=>void};

// prettier-ignore
export const FOUNTAIN_SCENE_IDS = {assembly:"fountain-assembly",hall:"fountain-hall"} as const;
// prettier-ignore
export const FOUNTAIN_GRID = {min:{x:0,y:0,z:0},max:{x:8,y:6,z:8}} as const;
// prettier-ignore
export const FACE_TO_INTENT:Record<WorkshopFace,FountainCellFace> = {front:"north",back:"south",right:"east",left:"west",top:"top",bottom:"bottom"};

const C = new Vector3(4 * SCALE, 1.2 * SCALE, 4 * SCALE);
const SPIN = 0.22;
const DRAG = 6;
type PartPlacement = {
  x: number;
  y: number;
  z: number;
  quarterTurn: 0 | 1 | 2 | 3;
};
type Snapshot = FountainWorkDetail["parts"][number];
type Callbacks = {
  onCellIntent: (intent: FountainCellIntent) => void;
  onHoverCellIntent?: (intent: FountainCellIntent) => void;
  onFailure: (error: unknown) => void;
};

// prettier-ignore
const clamp = (v:number,a:number,b:number) => Math.max(a,Math.min(b,v));
// prettier-ignore
const cellOf = (p:Vector3):FountainCellIntent => ({x:Math.round(p.x/SCALE),y:Math.round(p.y/SCALE),z:Math.round(p.z/SCALE),face:"top"});
// prettier-ignore
const faceOf = (n:Vector3):FountainCellFace => Math.abs(n.y)>0.5?(n.y>0?"top":"bottom"):Math.abs(n.x)>0.5?(n.x>0?"east":"west"):n.z>0?"north":"south";

function addPart(
  root: Group,
  part: WorkshopPart,
  p: PartPlacement,
  tint?: "valid" | "invalid",
): FountainPartMesh {
  const mesh = createFountainPartMesh(part, tint ? "ghost" : "placed");
  applyFountainPartPlacement(mesh, p);
  const size = rotatedSize(part.dimensions, p.quarterTurn);
  // prettier-ignore
  if(size)mesh.object.position.set((p.x+(size.width-1)/2)*SCALE,(p.y+(size.height-1)/2)*SCALE,(p.z+(size.depth-1)/2)*SCALE);
  if (tint) mesh.setGhostState(tint);
  root.add(mesh.object);
  return mesh;
}

export function createFountainAssemblyScene(
  canvas: HTMLCanvasElement,
  callbacks: Callbacks,
): Promise<FountainAssemblySceneHandle> {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "low-power",
    });
  } catch (error) {
    callbacks.onFailure(error);
    return Promise.resolve({
      setAssemblyView() {},
      showHallWork() {},
      dispose() {},
    });
  }
  renderer.outputColorSpace = SRGBColorSpace;
  const assembly = new Scene();
  assembly.background = new Color(0xe6f3ec);
  const hall = new Scene();
  hall.background = new Color(0xf5efe1);
  const root = new Group();
  const floorGeometry = new PlaneGeometry(8 * SCALE, 8 * SCALE);
  const floorMaterial = new MeshBasicMaterial({
    color: 0xd8eadf,
    side: DoubleSide,
  });
  const floor = new Mesh(floorGeometry, floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(4 * SCALE, 0, 4 * SCALE);
  const grid = new GridHelper(8 * SCALE, 8, 0x4b7f6b, 0x9db8a9);
  grid.position.set(4 * SCALE, 0.001, 4 * SCALE);
  root.add(floor, grid);
  assembly.add(root);
  const assemblyCamera = new PerspectiveCamera(46, 1, 0.01, 100);
  const hallCamera = new PerspectiveCamera(42, 1, 0.01, 100);
  const ray = new Raycaster();
  const pointer = new Vector2();
  let mode: "assembly" | "hall" = "assembly";
  let azimuth = 0.68;
  let elevation = 0.68;
  const distance = 3.8;
  let placed: FountainPartMesh[] = [];
  let ghost: FountainPartMesh | null = null;
  let hallRoot: Group | null = null;
  let hallParts: FountainPartMesh[] = [];
  let disposed = false;
  let notified = false;
  let frame = 0;
  let last = 0;
  let gesture: { id: number; x: number; y: number; dragged: boolean } | null =
    null;

  // prettier-ignore
  const fail = (e:unknown) => {if(!notified){notified=true;callbacks.onFailure(e);}};
  // prettier-ignore
  const aim = () => {assemblyCamera.position.set(C.x+distance*Math.sin(azimuth)*Math.cos(elevation),C.y+distance*Math.sin(elevation),C.z+distance*Math.cos(azimuth)*Math.cos(elevation));assemblyCamera.lookAt(C);};
  // prettier-ignore
  const resize = () => {const b=canvas.getBoundingClientRect(),w=Math.max(1,b.width),h=Math.max(1,b.height);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.55));renderer.setSize(w,h,false);assemblyCamera.aspect=w/h;hallCamera.aspect=w/h;assemblyCamera.updateProjectionMatrix();hallCamera.updateProjectionMatrix();};
  function clearPlaced(): void {
    for (const mesh of placed) {
      root.remove(mesh.object);
      mesh.dispose();
    }
    placed = [];
  }
  // prettier-ignore
  const clearGhost=()=>{if(ghost){root.remove(ghost.object);ghost.dispose();ghost=null;}};
  function clearHall(): void {
    if (hallRoot) hall.remove(hallRoot);
    for (const mesh of hallParts) mesh.dispose();
    hallRoot = null;
    hallParts = [];
  }
  // prettier-ignore
  const intentAt = (e:PointerEvent):FountainCellIntent|null => {const b=canvas.getBoundingClientRect();if(b.width<=0||b.height<=0)return null;pointer.set(((e.clientX-b.left)/b.width)*2-1,-((e.clientY-b.top)/b.height)*2+1);ray.setFromCamera(pointer,assemblyCamera);const hit=ray.intersectObjects([floor,...placed.map(m=>m.object)],true).find(h=>h.object instanceof Mesh);if(!hit)return null;if(hit.object===floor)return {...cellOf(hit.point),y:0,face:"top"};const n=hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);if(!n)return null;const inside=cellOf(hit.point.clone().addScaledVector(n,-SCALE*0.05));return {x:inside.x+Math.round(n.x),y:inside.y+Math.round(n.y),z:inside.z+Math.round(n.z),face:faceOf(n)};};
  // prettier-ignore
  const emit = (e:PointerEvent) => {const intent=intentAt(e);if(intent)callbacks.onCellIntent(intent);};
  // prettier-ignore
  const hover = (e:PointerEvent) => {if(disposed||mode!=="assembly"||gesture?.dragged)return;const intent=intentAt(e);if(intent)callbacks.onHoverCellIntent?.(intent);};
  // prettier-ignore
  const down = (e:PointerEvent) => {if(disposed||mode!=="assembly"||gesture||e.button!==0)return;e.preventDefault();gesture={id:e.pointerId,x:e.clientX,y:e.clientY,dragged:false};canvas.setPointerCapture(e.pointerId);};
  // prettier-ignore
  const move = (e:PointerEvent) => {if(disposed)return;if(!gesture||gesture.id!==e.pointerId){hover(e);return;}const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(!gesture.dragged&&Math.hypot(dx,dy)<DRAG){hover(e);return;}e.preventDefault();gesture.dragged=true;gesture.x=e.clientX;gesture.y=e.clientY;azimuth-=dx*0.008;elevation=clamp(elevation+dy*0.006,0.18,1.25);aim();};
  // prettier-ignore
  const up = (e:PointerEvent) => {if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);if(!g.dragged&&mode==="assembly")emit(e);};
  // prettier-ignore
  const cancel = (e:PointerEvent) => {if(gesture?.id===e.pointerId)gesture=null;};
  // prettier-ignore
  const contextLost = (e:Event) => {e.preventDefault();fail(new Error("WEBGL_CONTEXT_LOST"));};
  // prettier-ignore
  const tick = (time:number) => {if(disposed)return;const dt=last?Math.min((time-last)/1000,0.085):0;last=time;if(mode==="hall"){if(hallRoot)hallRoot.rotation.y+=dt*SPIN;renderer.render(hall,hallCamera);}else renderer.render(assembly,assemblyCamera);frame=requestAnimationFrame(tick);};
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("webglcontextlost", contextLost);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  aim();
  frame = requestAnimationFrame(tick);

  // prettier-ignore
  const asPart = (s:Snapshot):WorkshopPart => ({id:s.id,dimensions:s.dimensions,faces:s.faces as WorkshopFaces|undefined});
  const handle: FountainAssemblySceneHandle = {
    setAssemblyView(view) {
      if (disposed) return;
      clearPlaced();
      clearGhost();
      mode = "assembly";
      for (const item of view.placements) {
        // prettier-ignore
        const part = view.parts.find(c=>c.id===item.partId);
        if (!part) continue;
        // prettier-ignore
        placed.push(addPart(root,part,{x:item.origin.x,y:item.origin.y,z:item.origin.z,quarterTurn:item.rotation}));
      }
      const candidate = view.ghost;
      if (!candidate) return;
      // prettier-ignore
      const part = view.parts.find(item=>item.id===candidate.placement.partId);
      if (!part) return;
      // prettier-ignore
      ghost = addPart(root,part,{x:candidate.placement.origin.x,y:candidate.placement.origin.y,z:candidate.placement.origin.z,quarterTurn:candidate.placement.rotation},candidate.result.ok?"valid":"invalid");
    },
    showHallWork(work) {
      if (disposed) return;
      clearHall();
      mode = "hall";
      if (!work) return;
      const group = new Group();
      for (const item of work.placements) {
        const snapshot = work.parts.find((part) => part.id === item.partId);
        if (!snapshot) continue;
        // prettier-ignore
        hallParts.push(addPart(group,asPart(snapshot),{x:item.position.x,y:item.position.y,z:item.position.z,quarterTurn:item.rotation}));
      }
      const box = new Box3().setFromObject(group);
      if (box.isEmpty()) return;
      const radius = Math.max(0.5, box.getBoundingSphere(new Sphere()).radius);
      group.position.sub(box.getCenter(new Vector3()));
      hall.add(group);
      hallRoot = group;
      const fov = (hallCamera.fov * Math.PI) / 180;
      const fit = (radius / Math.sin(fov / 2)) * 1.28;
      hallCamera.position.set(0, radius * 0.18, fit);
      hallCamera.lookAt(0, 0, 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("webglcontextlost", contextLost);
      clearPlaced();
      clearGhost();
      clearHall();
      floorGeometry.dispose();
      floorMaterial.dispose();
      grid.geometry.dispose();
      const materials = Array.isArray(grid.material)
        ? grid.material
        : [grid.material];
      for (const material of materials) material.dispose();
      renderer.dispose();
    },
  };
  return Promise.resolve(handle);
}
