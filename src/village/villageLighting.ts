import { DirectionalLight, HemisphereLight, type Scene } from "three";
export function addLighting(scene: Scene) {
  scene.add(new HemisphereLight(0xfff7dd, 0x7a927e, 2.1));
  const sun = new DirectionalLight(0xffefcf, 2.2);
  sun.position.set(-21, 34, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -34,
    right: 34,
    top: 34,
    bottom: -34,
    near: 1,
    far: 78,
  });
  sun.shadow.normalBias = 0.04;
  sun.shadow.bias = -0.00015;
  scene.add(sun);
}
