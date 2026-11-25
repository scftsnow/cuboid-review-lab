import { Color, Fog, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import type { ClassroomSession } from "../classroom/classroomContract";
import { createClassroomPeers } from "./classroomPeers";
import { addVillageSigns } from "./villageSigns";
import { createBlocks } from "./villageBlocks";
import {
  drawBuildings,
  isWalkable,
  nearWorkshopDoor,
} from "./villageBuildings";
import { drawScenery } from "./villageScenery";
import { drawTerrain } from "./villageTerrain";
import { createVillagePlayer } from "./villagePlayer";
import { createVillageCamera } from "./villageCamera";
import { addLighting } from "./villageLighting";
import { createVillageMotion } from "./villageMotion";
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
  village.fog = new Fog(0x9edbd0, 63, 150);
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
      createVillagePlayer(),
      createWorkshopRoom(),
    ]);
    drawTerrain(blocks);
    drawBuildings(blocks);
    drawScenery(blocks);
    blocks.finish();
    const disposeSigns = addVillageSigns(village);
    village.add(avatar.root);
    addLighting(village);
    addLighting(room.scene);

    const view = createVillageCamera();
    const model = createWorkshopModel(room.scene, canvas, view.camera);
    const position = avatar.root.position;
    let spawnX = 0;
    let disposed = false;
    let classmates: ReturnType<typeof createClassroomPeers> | undefined;

    async function join(session: ClassroomSession) {
      await avatar.select(session.profile.avatarId);
      if (disposed) return;
      spawnX = avatar.moveToClassSpawn(session.spawnIndex);
      classmates = createClassroomPeers(session, avatar, {
        village,
        workshop: room.scene,
      });
    }
    let location = village;
    let phase: VillagePhase = "overview";
    let nearby = false;
    let elapsed = 0;
    let lastTime = 0;
    let frame = 0;
    const motion = createVillageMotion(avatar.root);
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
        moving = motion.step(dt, outside ? isWalkable : canWalkInRoom);
        view.update(
          position,
          avatar.root.rotation.y,
          outside ? "outdoors" : "room",
          1,
        );
        checkProximity();
      }
      if (phase === "study")
        view.update(position, avatar.root.rotation.y, "study", 1);
      classmates?.tick(
        dt,
        location === room.scene
          ? "workshop"
          : phase === "walk"
            ? "village"
            : null,
      );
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
          avatar.root.rotation.y,
          toEntrance ? "outdoors" : "study",
          elapsed / duration,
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
      view.update(position, avatar.root.rotation.y, "outdoors", 1);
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
      position.x = Math.max(-1.55, Math.min(1.55, spawnX));
      avatar.root.rotation.y = Math.PI;
      motion.input(0, 0);
      phase = "room";
      nearby = false;
      view.update(position, avatar.root.rotation.y, "room", 1);
      return true;
    }

    function enableStudy() {
      phase = "study";
      avatar.root.visible = false;
      view.update(position, avatar.root.rotation.y, "study", 1);
      callbacks.onStudy();
    }

    function openBench(reducedMotion: boolean) {
      if (phase !== "room" || !nearby) return false;
      motion.input(0, 0);
      if (reducedMotion) enableStudy();
      else beginTransition("bench-travel");
      return true;
    }

    function closeBench() {
      model.clear();
      phase = "room";
      avatar.root.visible = true;
      view.update(position, avatar.root.rotation.y, "room", 1);
    }

    frame = requestAnimationFrame(tick);
    return {
      start,
      join,
      move: motion.input,
      enterRoom,
      openBench,
      closeBench,
      model,
      dispose() {
        disposed = true;
        cancelAnimationFrame(frame);
        observer.disconnect();
        model.clear();
        classmates?.dispose();
        disposeSigns();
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
