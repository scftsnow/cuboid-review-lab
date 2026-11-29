import { Box3, PerspectiveCamera, Scene } from "three";
import { expect, test } from "vitest";
import { getSolidTopology } from "../../src/geometry/solid";
import { buildSolidScene } from "../../src/scene/solidScene";
import { createWorkshopModel } from "../../src/village/workshopModel";
import { benchSurface } from "../../src/village/workshopRoom";

test.each([
  { id: "solid-cube", scale: 0.94 },
  { id: "solid-cube", scale: 1 },
  { id: "solid-cuboid", scale: 1.05 },
] as const)(
  "$id at scale $scale stays above the workbench",
  ({ id, scale }) => {
    const topology = getSolidTopology(id);
    if (!topology.ok) throw new Error(`Missing topology for ${id}`);
    const { scene, pickables } = buildSolidScene(topology.value);
    const room = new Scene();
    const camera = new PerspectiveCamera(45, 16 / 9);
    const model = createWorkshopModel(room, {} as HTMLCanvasElement, camera);
    let rotate: (dx: number, dy: number) => void = () => {};
    const clear = model.show({
      source: scene,
      pickables,
      scale,
      onPick: () => {},
      attachPointer(surface) {
        rotate = surface.rotate;
        return () => {};
      },
    });
    const bounds = new Box3();
    for (const [dx, dy] of [
      [60, 76],
      [103, 0],
      [50, 56],
      [-15, -83],
    ]) {
      rotate(dx, dy);
      expect(bounds.setFromObject(room, true).min.y).toBeGreaterThan(
        benchSurface.y + 0.035,
      );
    }
    clear();
  },
);
