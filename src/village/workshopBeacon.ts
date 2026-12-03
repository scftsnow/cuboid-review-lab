import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PointLight,
  type Scene,
} from "three";
import type { TopicId } from "../lesson/topics";
import { workshopDoors } from "./villageBuildings";

export function createWorkshopBeacon(scene: Scene) {
  const doors = workshopDoors();
  const root = new Group();
  const trim = new BoxGeometry(1, 1, 1);
  const marker = new OctahedronGeometry(0.38);
  const gold = new MeshBasicMaterial({ color: 0xffce57, toneMapped: false });
  const light = new PointLight(0xffbe62, 24, 10);
  light.position.set(0, 2.3, 2.15);
  root.add(light);
  for (const [x, y, width, height] of [
    [-0.72, 1.38, 0.1, 2.23],
    [0.72, 1.38, 0.1, 2.23],
    [0, 2.49, 1.53, 0.1],
    [0, 0.23, 1.53, 0.1],
  ]) {
    const edge = new Mesh(trim, gold);
    edge.position.set(x, y, 0.45);
    edge.scale.set(width, height, 0.07);
    root.add(edge);
  }
  const beacon = new Mesh(marker, gold);
  beacon.position.set(0, 5.2, -1.1);
  root.add(beacon);
  root.visible = false;
  scene.add(root);

  return {
    show(topic: TopicId | null) {
      const door = doors.find(({ topicId }) => topicId === topic);
      root.visible = !!door;
      if (door) root.position.set(door.x, 0, door.z);
    },
    dispose() {
      root.removeFromParent();
      trim.dispose();
      marker.dispose();
      gold.dispose();
      light.dispose();
    },
  };
}
