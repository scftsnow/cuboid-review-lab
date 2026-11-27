import { Color, Scene, Vector3 } from "three";
import { TOPIC_ORDER, type TopicId } from "../lesson/topics";
import { createBlocks, type BlockMaterial } from "./villageBlocks";

export const workshopSpawn = new Vector3(0, 0, 4.45);
export const benchSurface = new Vector3(0, 1.12, -2.48);

type BlocksApi = Awaited<ReturnType<typeof createBlocks>>;
type TopicDecor = { id: TopicId; scene: Scene; dispose: () => void };

const TOPIC_POINTS: Record<TopicId, BlockMaterial> = {
  SOLID: "cream",
  SKETCH: "blueRoof",
  FACES: "flowerRed",
  "NET-C": "light",
  "NET-R": "banner",
};

function addCuboidEdges(
  blocks: BlocksApi,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  material: BlockMaterial,
) {
  for (const sideX of [-1, 1]) {
    for (const sideY of [-1, 1]) {
      blocks.box(
        material,
        x + (sideX * width) / 2,
        y + (sideY * height) / 2,
        z,
        0.05,
        0.05,
        depth,
      );
    }
  }
  for (const sideX of [-1, 1]) {
    for (const sideZ of [-1, 1]) {
      blocks.box(
        material,
        x + (sideX * width) / 2,
        y,
        z + (sideZ * depth) / 2,
        0.05,
        height,
        0.05,
      );
    }
  }
  for (const sideY of [-1, 1]) {
    for (const sideZ of [-1, 1]) {
      blocks.box(
        material,
        x,
        y + (sideY * height) / 2,
        z + (sideZ * depth) / 2,
        width,
        0.05,
        0.05,
      );
    }
  }
}

function addTopicTools(blocks: BlocksApi, id: TopicId) {
  const z = benchSurface.z;
  switch (id) {
    case "SOLID":
      break;
    case "SKETCH":
      blocks.box("blueRoof", 0.45, 1.145, z, 2.55, 0.04, 1.4);
      for (const x of [-0.5, 0.05, 0.6, 1.15]) {
        blocks.box("cream", x, 1.17, z, 0.03, 0.02, 1.4);
      }
      for (const offset of [-0.45, 0, 0.45]) {
        blocks.box("cream", 0.45, 1.17, z + offset, 2.55, 0.02, 0.03);
      }
      blocks.box("stone", 0.55, 1.48, z + 0.1, 0.78, 0.55, 0.59);
      addCuboidEdges(blocks, 0.55, 1.48, z + 0.1, 0.85, 0.62, 0.66, "cream");
      blocks.box("log", -0.95, 1.2, z - 0.42, 0.75, 0.06, 0.09);
      break;
    case "FACES":
      blocks.box("stone", 0.62, 1.44, z, 1.12, 0.6, 0.86);
      blocks.box("flowerRed", 0.62, 1.44, z + 0.44, 0.86, 0.44, 0.04);
      blocks.box("blueRoof", 1.19, 1.44, z, 0.04, 0.44, 0.66);
      blocks.box("banner", 0.62, 1.75, z, 0.88, 0.04, 0.66);
      blocks.box("cream", -0.9, 1.16, z, 0.62, 0.06, 0.62);
      blocks.box("flower", -0.9, 1.2, z, 0.42, 0.04, 0.42);
      break;
    case "NET-C":
      for (const x of [-0.72, -0.24, 0.24, 0.72]) {
        blocks.box("cream", x, 1.16, z - 0.15, 0.44, 0.06, 0.44);
      }
      blocks.box("flower", 0.24, 1.16, z + 0.33, 0.44, 0.06, 0.44);
      blocks.box("flower", 0.24, 1.16, z - 0.63, 0.44, 0.06, 0.44);
      break;
    case "NET-R":
      for (const x of [-0.72, 0, 0.72]) {
        blocks.box("cream", x, 1.16, z - 0.2, 0.64, 0.06, 0.42);
        blocks.box("flower", x, 1.16, z + 0.3, 0.42, 0.06, 0.64);
      }
      break;
  }
}

async function buildTopicDecor(id: TopicId): Promise<TopicDecor> {
  const scene = new Scene();
  scene.name = `workshop-topic-${id}`;
  const blocks = await createBlocks(scene);
  if (id !== "SOLID") {
    blocks.box(
      TOPIC_POINTS[id],
      -1.78,
      1.17,
      benchSurface.z + 0.55,
      0.42,
      0.06,
      0.28,
    );
    addTopicTools(blocks, id);
  }
  blocks.finish();
  return { id, scene, dispose: blocks.dispose };
}

export async function createWorkshopRoom() {
  const scene = new Scene();
  scene.background = new Color(0x565048);
  const blocks = await createBlocks(scene);
  blocks.box("planks", 0, -0.15, 0, 11, 0.3, 11);
  blocks.box("plaster", 0, 1.9, -5.5, 11.5, 3.8, 0.38);
  blocks.box("plaster", -5.5, 1.74, -1.05, 0.36, 3.48, 9);
  blocks.box("plaster", 5.5, 1.74, -1.05, 0.36, 3.48, 9);
  blocks.box("log", 0, 3.75, -5.29, 11.4, 0.28, 0.33);
  blocks.box("path", 0, 0.013, 1.9, 2.45, 0.027, 7.1);

  for (const x of [-5.1, -1.88, 1.88, 5.1]) {
    blocks.box("log", x, 1.83, -5.24, 0.35, 3.64, 0.33);
  }
  for (const x of [-3.48, 0, 3.48]) {
    blocks.box("log", x, 2.54, -5.24, 1.75, 1.4, 0.3);
    blocks.box("window", x, 2.54, -5.04, 1.49, 1.13, 0.1);
    blocks.box("cream", x, 2.54, -4.97, 0.09, 1.11, 0.07);
    blocks.box("cream", x, 2.54, -4.97, 1.49, 0.09, 0.07);
  }

  blocks.box("planks", benchSurface.x, 1.01, benchSurface.z, 4.3, 0.22, 1.68);
  blocks.box("door", 0, 0.78, benchSurface.z, 3.94, 0.23, 1.35);
  for (const x of [-1.8, 1.8]) {
    for (const z of [benchSurface.z - 0.58, benchSurface.z + 0.58]) {
      blocks.box("log", x, 0.46, z, 0.29, 0.92, 0.29);
    }
    blocks.box("cream", x, 1.13, benchSurface.z, 0.34, 0.04, 0.6);
  }

  for (const x of [-4.16, 4.16]) {
    blocks.box("planks", x, 0.45, -3.93, 1.7, 0.9, 1.1);
    blocks.box("door", x, 0.9, -3.93, 1.76, 0.2, 1.13);
    blocks.box("light", x, 2.3, -5.02, 0.32, 0.44, 0.3);
    blocks.box("log", x, 2.58, -5.1, 0.55, 0.14, 0.32);
    blocks.box("stone", x, 1.18, -3.91, 0.52, 0.32, 0.48);
    blocks.box("banner", x + 0.54, 1.14, -3.91, 0.35, 0.25, 0.37);
  }
  blocks.finish();
  const topicDecor = await Promise.all(TOPIC_ORDER.map(buildTopicDecor));
  for (const decor of topicDecor) {
    decor.scene.visible = decor.id === "SOLID";
    scene.add(decor.scene);
  }
  return {
    scene,
    dispose: () => {
      blocks.dispose();
      topicDecor.forEach((decor) => decor.dispose());
    },
    setTopic(topicId: TopicId | null): void {
      for (const decor of topicDecor) {
        decor.scene.visible = decor.id === topicId;
      }
    },
  };
}

export function canWalkInRoom(x: number, z: number) {
  return (
    Math.abs(x) < 4.94 &&
    z > -3.3 &&
    z < 5.13 &&
    (Math.abs(x) > 2.46 || Math.abs(z - benchSurface.z) > 1.12)
  );
}

export function nearBench(x: number, z: number) {
  return Math.abs(x) < 2.2 && z > benchSurface.z && z < benchSurface.z + 2.75;
}
