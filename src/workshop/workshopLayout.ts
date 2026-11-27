import { TOPICS, TOPIC_ORDER, type TopicId } from "../lesson/topics";

export type WorkshopPose = { x: number; z: number; yaw: number };

export type WorkshopBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type BenchTool =
  "glass" | "blueprint" | "turntable" | "squareTiles" | "planks" | "blocks";

export type WorkshopBenchLayout = {
  stepId: string;
  labelKo: string;
  x: number;
  z: number;
  approach: WorkshopPose;
  tool: BenchTool;
};

export type WorkshopObstacle = {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type WorkshopRoomLayout = {
  topicId: TopicId;
  titleKo: string;
  entry: WorkshopPose;
  bounds: WorkshopBounds;
  benches: readonly WorkshopBenchLayout[];
  obstacles: readonly WorkshopObstacle[];
};

type BenchDetail = { labelKo: string; tool: BenchTool };

const BENCH_Z = 4;
const APPROACH_OFFSET_Z = 2.2;
const BENCH_HALF_WIDTH = 0.9;
const BENCH_HALF_DEPTH = 0.4;

const ROOM_BOUNDS: WorkshopBounds = Object.freeze({
  minX: -12,
  maxX: 12,
  minZ: -8,
  maxZ: 8,
});

const ROOM_ENTRY: WorkshopPose = Object.freeze({ x: 0, z: -6, yaw: 0 });

const BENCH_DETAILS: Readonly<Record<TopicId, readonly BenchDetail[]>> =
  Object.freeze({
    SOLID: [
      { labelKo: "도형 관찰대", tool: "turntable" },
      { labelKo: "분류 선택대", tool: "blocks" },
      { labelKo: "박스 살피대", tool: "glass" },
      { labelKo: "개수 세기대", tool: "blocks" },
    ],
    SKETCH: [
      { labelKo: "바라보기대", tool: "turntable" },
      { labelKo: "모양 예상대", tool: "blueprint" },
      { labelKo: "선 수리대", tool: "blueprint" },
      { labelKo: "부분 그리기대", tool: "squareTiles" },
      { labelKo: "완성 그리기대", tool: "blueprint" },
    ],
    FACES: [
      { labelKo: "기준 면 찾기대", tool: "turntable" },
      { labelKo: "같은 면 찾기대", tool: "glass" },
      { labelKo: "면 관계 판단대", tool: "glass" },
      { labelKo: "면 선택대", tool: "glass" },
    ],
    "NET-C": [
      { labelKo: "전개도 관찰대", tool: "turntable" },
      { labelKo: "접힘 예상대", tool: "blueprint" },
      { labelKo: "면 대응대", tool: "squareTiles" },
      { labelKo: "전개도 수리대", tool: "squareTiles" },
      { labelKo: "부분 완성대", tool: "squareTiles" },
      { labelKo: "정육면체 완성대", tool: "blocks" },
    ],
    "NET-R": [
      { labelKo: "전개도 관찰대", tool: "turntable" },
      { labelKo: "접힘 예상대", tool: "blueprint" },
      { labelKo: "면 대응대", tool: "planks" },
      { labelKo: "전개도 수리대", tool: "planks" },
      { labelKo: "부분 완성대", tool: "squareTiles" },
      { labelKo: "직육면체 완성대", tool: "blocks" },
    ],
  });

function benchX(index: number, count: number): number {
  return count === 1 ? 0 : -8.5 + (17 * index) / (count - 1);
}

function createLayout(topicId: TopicId): WorkshopRoomLayout {
  const topic = TOPICS[topicId];
  const details = BENCH_DETAILS[topicId];
  const benches: readonly WorkshopBenchLayout[] = Object.freeze(
    topic.stepIds.map((stepId, index) => {
      const detail = details[index];
      const x = benchX(index, topic.stepIds.length);
      return Object.freeze({
        stepId,
        labelKo: detail.labelKo,
        x,
        z: BENCH_Z,
        approach: Object.freeze({
          x,
          z: BENCH_Z - APPROACH_OFFSET_Z,
          yaw: 0,
        }),
        tool: detail.tool,
      });
    }),
  );
  const obstacles: readonly WorkshopObstacle[] = Object.freeze(
    benches.map((bench) =>
      Object.freeze({
        id: `${bench.stepId}-body`,
        minX: bench.x - BENCH_HALF_WIDTH,
        maxX: bench.x + BENCH_HALF_WIDTH,
        minZ: bench.z - BENCH_HALF_DEPTH,
        maxZ: bench.z + BENCH_HALF_DEPTH,
      }),
    ),
  );
  return Object.freeze({
    topicId,
    titleKo: topic.titleKo,
    entry: ROOM_ENTRY,
    bounds: ROOM_BOUNDS,
    benches,
    obstacles,
  });
}

const LAYOUTS: readonly WorkshopRoomLayout[] = Object.freeze(
  TOPIC_ORDER.map(createLayout),
);

export function getWorkshopLayout(topicId: unknown): WorkshopRoomLayout | null {
  if (typeof topicId !== "string") {
    return null;
  }
  return LAYOUTS.find((layout) => layout.topicId === topicId) ?? null;
}

export function findBenchLayout(
  topicId: unknown,
  stepId: unknown,
): WorkshopBenchLayout | null {
  if (typeof stepId !== "string") {
    return null;
  }
  const layout = getWorkshopLayout(topicId);
  if (layout === null) {
    return null;
  }
  return layout.benches.find((bench) => bench.stepId === stepId) ?? null;
}

export function listWorkshopLayouts(): readonly WorkshopRoomLayout[] {
  return LAYOUTS;
}
