import {
  Color,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import type { ClassroomWorkDetail } from "../classroom/classroomWorkContract";
import {
  createFountainBuildDisplay,
  FOUNTAIN_FLOOR_CENTER,
} from "./fountainBuildDisplay";
import { createFountainHallScene } from "./fountainHallScene";
import type { FountainBuildView, FountainHit } from "./fountainInteraction";

export const FOUNTAIN_SCENE_IDS = {
  assembly: "fountain-assembly",
  hall: "fountain-hall",
} as const;
export type FountainCanvasMode = keyof typeof FOUNTAIN_SCENE_IDS;

export type FountainAssemblySceneHandle = {
  setAssemblyView: (view: FountainBuildView) => void;
  zoomHall: (step: number) => void;
  zoomAssembly: (factor: number) => void;
  showHallWork: (work: ClassroomWorkDetail | null) => void;
  hit: (x: number, y: number, ignore?: string) => FountainHit | null;
  rotate: (dx: number, dy: number) => void;
  dispose: () => void;
};

export function createFountainAssemblyScene(
  canvas: HTMLCanvasElement,
  mode: FountainCanvasMode,
  onFailure: (error: unknown) => void,
): FountainAssemblySceneHandle | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "low-power",
    });
  } catch (error) {
    onFailure(error);
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  const assembly = new Scene();
  assembly.background = new Color(0xe6f3ec);
  const build =
    mode === "assembly" ? createFountainBuildDisplay(assembly) : null;
  const hall = mode === "hall" ? createFountainHallScene() : null;
  const camera = new PerspectiveCamera(46, 1, 0.01, 100);
  const focus = new Vector3(FOUNTAIN_FLOOR_CENTER, 0.45, FOUNTAIN_FLOOR_CENTER);
  const ray = new Raycaster();
  const pointer = new Vector2();
  let azimuth = 0.68;
  let elevation = 0.68;
  let assemblyZoom = 1;
  let viewportWidth = 1;
  let viewportHeight = 1;
  if (build) canvas.dataset.assemblyZoom = String(assemblyZoom);
  let frame = 0;
  let lastTime = 0;

  function aim() {
    const distance = 6.9 / (Math.min(1, camera.aspect) * assemblyZoom);
    camera.position.set(
      focus.x + distance * Math.sin(azimuth) * Math.cos(elevation),
      focus.y + distance * Math.sin(elevation),
      focus.z + distance * Math.cos(azimuth) * Math.cos(elevation),
    );
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    build?.handles.update(camera, viewportWidth, viewportHeight);
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    viewportWidth = w;
    viewportHeight = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    aim();
    hall?.resize(w / h);
  }

  function tick(time: number) {
    const elapsed = lastTime ? Math.min((time - lastTime) / 1000, 0.085) : 0;
    lastTime = time;
    hall?.tick(elapsed);
    renderer.render(hall?.scene ?? assembly, hall?.camera ?? camera);
    frame = requestAnimationFrame(tick);
  }

  function contextLost(event: Event) {
    event.preventDefault();
    onFailure(new Error("WEBGL_CONTEXT_LOST"));
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener("webglcontextlost", contextLost);
  resize();
  frame = requestAnimationFrame(tick);

  return {
    setAssemblyView(view) {
      build?.sync(view);
      build?.handles.update(camera, viewportWidth, viewportHeight);
    },
    showHallWork: (work) => hall?.show(work),
    zoomHall: (step) => hall?.zoom(step),
    zoomAssembly(factor) {
      if (!build || factor === 1) return;
      assemblyZoom = Math.max(0.65, Math.min(2.2, assemblyZoom * factor));
      canvas.dataset.assemblyZoom = String(assemblyZoom);
      aim();
    },
    hit(x, y, ignore) {
      if (!build) return null;
      const rect = canvas.getBoundingClientRect();
      const viewX = x - rect.left;
      const viewY = y - rect.top;
      const corner =
        !ignore &&
        build.handles.hit(viewX, viewY, rect.width, rect.height, camera);
      if (corner) return corner;
      pointer.set((viewX / rect.width) * 2 - 1, -(viewY / rect.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      return build.hit(ray, ignore);
    },
    rotate(dx, dy) {
      if (hall) {
        hall.rotate(dx, dy);
        return;
      }
      azimuth -= dx * 0.008;
      elevation = Math.max(0.18, Math.min(1.25, elevation + dy * 0.006));
      aim();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", contextLost);
      if (build) delete canvas.dataset.assemblyZoom;
      build?.dispose();
      hall?.dispose();
      renderer.dispose();
    },
  };
}
