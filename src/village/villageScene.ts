import {
  Color,
  Fog,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Vector3,
} from "three";
import { createBlocks } from "./villageBlocks";
import {
  drawBuildings,
  isWalkable,
  nearWorkshopDoor,
} from "./villageBuildings";
import { drawScenery } from "./villageScenery";
import { drawTerrain } from "./villageTerrain";
import { loadAvatar } from "./villageAvatar";
import { createVillageCamera } from "./villageCamera";
import { addLighting } from "./villageLighting";
import { createWorkshopModel } from "./workshopModel";
import {
  canWalkInRoom,
  createWorkshopRoom,
  nearBench,
  workshopSpawn,
} from "./workshopRoom";

type VillagePhase =
  "overview" | "travel" | "walk" | "room" | "bench-travel" | "study";
type Callbacks = {
  onWalk: () => void;
  onApproach: (inRange: boolean) => void;
  onStudy: () => void;
};

export async function createVillageScene(
  canvas: HTMLCanvasElement,
  callbacks: Callbacks,
) {
  const village = new Scene();
  village.background = new Color(0x9edbd0);
  village.fog = new Fog(0x9edbd0, 38, 104);
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;

  try {
    const [blocks, avatar, room] = await Promise.all([
      createBlocks(village),
      loadAvatar(),
      createWorkshopRoom(),
    ]);
    drawTerrain(blocks);
    drawBuildings(blocks);
    drawScenery(blocks);
    blocks.finish();
    village.add(avatar.root);
    addLighting(village);
    addLighting(room.scene);

    const view = createVillageCamera();
    const model = createWorkshopModel(room.scene, canvas, view.camera);
    const position = avatar.root.position;
    let location = village;
    let phase: VillagePhase = "overview";
    let nearby = false;
    let elapsed = 0;
    let lastTime = 0;
    let frame = 0;
    const input = { x: 0, z: 0 };
    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.55));
      renderer.setSize(Math.max(1, width), Math.max(1, height), false);
      view.resize(width || 1, height || 1, phase === "overview");
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    function tick(time: number) {
      const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.085) : 0;
      lastTime = time;
      if (phase === "travel" || phase === "bench-travel") animateCamera(dt);
      let moving = false;
      if (phase === "walk" || phase === "room") {
        const outside = phase === "walk";
        moving = moveAvatar(
          position,
          input.x,
          input.z,
          dt,
          outside ? isWalkable : canWalkInRoom,
        );
        if (moving) avatar.root.rotation.y = Math.atan2(input.x, input.z);
        view.update(position, outside ? "outdoors" : "room", 1, dt);
        checkProximity();
      }
      if (phase === "study") view.update(position, "study", 1, dt);
      avatar.animate(moving, dt);
      renderer.render(location, view.camera);
      frame = requestAnimationFrame(tick);
    }

    function animateCamera(dt: number) {
      elapsed += dt;
      const toEntrance = phase === "travel";
      const duration = toEntrance ? 2.2 : 0.78;
      if (elapsed >= duration) {
        if (toEntrance) enableWalking();
        else enableStudy();
      } else {
        view.update(
          position,
          toEntrance ? "outdoors" : "study",
          elapsed / duration,
          dt,
        );
      }
    }

    function checkProximity() {
      const inRange =
        phase === "walk"
          ? nearWorkshopDoor(position.x, position.z)
          : nearBench(position.x, position.z);
      if (nearby === inRange) return;
      nearby = inRange;
      callbacks.onApproach(nearby);
    }

    function enableWalking() {
      phase = "walk";
      view.finish(position, "outdoors");
      callbacks.onWalk();
    }

    function beginTransition(next: "travel" | "bench-travel") {
      elapsed = 0;
      phase = next;
      view.begin();
    }

    function start(reducedMotion: boolean) {
      if (phase !== "overview") return;
      if (reducedMotion) enableWalking();
      else beginTransition("travel");
    }

    function enterRoom() {
      if (phase !== "walk" || !nearby) return false;
      room.scene.add(avatar.root);
      location = room.scene;
      position.copy(workshopSpawn);
      avatar.root.rotation.y = Math.PI;
      move(0, 0);
      phase = "room";
      nearby = false;
      view.finish(position, "room");
      return true;
    }

    function enableStudy() {
      phase = "study";
      avatar.root.visible = false;
      view.finish(position, "study");
      callbacks.onStudy();
    }

    function openBench(reducedMotion: boolean) {
      if (phase !== "room" || !nearby) return false;
      move(0, 0);
      if (reducedMotion) enableStudy();
      else beginTransition("bench-travel");
      return true;
    }

    function closeBench() {
      model.clear();
      phase = "room";
      avatar.root.visible = true;
      view.finish(position, "room");
    }

    function move(x: number, z: number) {
      input.x = x;
      input.z = z;
    }

    frame = requestAnimationFrame(tick);
    return {
      start,
      move,
      enterRoom,
      openBench,
      closeBench,
      model,
      dispose() {
        cancelAnimationFrame(frame);
        observer.disconnect();
        model.clear();
        blocks.dispose();
        room.dispose();
        avatar.dispose();
        renderer.dispose();
      },
    };
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}

export type VillageWorld = Awaited<ReturnType<typeof createVillageScene>>;

function moveAvatar(
  pos: Vector3,
  dx: number,
  dz: number,
  dt: number,
  canWalk: (x: number, z: number) => boolean,
) {
  if (dx === 0 && dz === 0) return false;
  const stride = 3.5 * dt;
  const nextX = pos.x + dx * stride;
  const nextZ = pos.z + dz * stride;
  const previousX = pos.x;
  const previousZ = pos.z;
  if (canWalk(nextX, pos.z)) pos.x = nextX;
  if (canWalk(pos.x, nextZ)) pos.z = nextZ;
  return pos.x !== previousX || pos.z !== previousZ;
}
