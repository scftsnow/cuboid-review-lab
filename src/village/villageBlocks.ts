import {
  BoxGeometry,
  ClampToEdgeWrapping,
  Mesh,
  MeshLambertMaterial,
  NearestFilter,
  NearestMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type BufferGeometry,
  type Scene,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const fabric = {
  grass: ["grass_top", 0xd3ed9a],
  earth: ["grass_side", 0xe4d0ae],
  sand: ["sand_ugly_2", 0xffe9a8],
  path: ["sandstone_tiles", 0xeece9e],
  stone: ["limestone_bricks", 0xd5c9b3],
  plaster: ["limestone", 0xffe8c0],
  planks: ["beech_planks", 0xc79b73],
  log: ["oak_log_side", 0x9d7157],
  roof: ["granite_bricks", 0xd77b66],
  blueRoof: ["rhyolite_tiles", 0x87bbc9],
  yellowRoof: ["sandstone_tiles", 0xffcd83],
  greenRoof: ["serpentine_bricks", 0x9cc9ad],
  leaves: ["oak_leaves", 0x9ec878],
  goldenLeaves: ["beech_leaves", 0xe9bf68],
  door: ["oak_planks", 0x6c554b],
  water: ["", 0x4fbeb6],
  ripple: ["", 0x74cec4],
  foam: ["", 0x97dacf],
  wellWater: ["", 0x5bbdc6],
  window: ["", 0x31605c],
  light: ["", 0xffdc8a],
  banner: ["", 0xe6915d],
  cream: ["", 0xfff1bc],
  rock: ["", 0x9caa9c],
  flower: ["", 0xffda73],
  flowerRed: ["", 0xeb8a74],
  cloud: ["", 0xfffaf0],
} as const;

export type BlockMaterial = keyof typeof fabric;
export type Blocks = Awaited<ReturnType<typeof createBlocks>>;

export async function createBlocks(scene: Scene) {
  const loader = new TextureLoader();
  const materials = new Map<BlockMaterial, MeshLambertMaterial>(
    await Promise.all(
      Object.entries(fabric).map(async ([name, [file, color]]) => {
        const map = file
          ? await loader.loadAsync(
              `${import.meta.env.BASE_URL}village-assets/${file}.png`,
            )
          : null;
        if (map) {
          map.colorSpace = SRGBColorSpace;
          map.magFilter = NearestFilter;
          map.minFilter = NearestMipmapLinearFilter;
          map.wrapS = map.wrapT =
            file === "grass_side" ? ClampToEdgeWrapping : RepeatWrapping;
          map.anisotropy = 4;
        }
        return [
          name as BlockMaterial,
          new MeshLambertMaterial({
            map,
            color,
            emissive: name === "light" ? 0xe49d47 : 0,
            emissiveIntensity: 0.45,
          }),
        ] as const;
      }),
    ),
  );
  const groups = new Map<BlockMaterial, BufferGeometry[]>();
  const meshes: Mesh[] = [];

  function box(
    material: BlockMaterial,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ) {
    const geometry = new BoxGeometry(width, height, depth);
    if (material !== "earth") {
      const uv = geometry.attributes.uv;
      const tile = (size: number) => Math.max(1, Math.round(size));
      const spans = [
        [depth, height],
        [depth, height],
        [width, depth],
        [width, depth],
        [width, height],
        [width, height],
      ] as const;
      spans.forEach(([uSpan, vSpan], face) => {
        for (let offset = 0; offset < 4; offset++) {
          const index = face * 4 + offset;
          uv.setXY(
            index,
            uv.getX(index) * tile(uSpan),
            uv.getY(index) * tile(vSpan),
          );
        }
      });
    }
    geometry.translate(x, y, z);
    const group = groups.get(material) ?? [];
    group.push(geometry);
    groups.set(material, group);
  }

  function finish() {
    for (const [name, geometries] of groups) {
      const geometry = mergeGeometries(geometries);
      geometries.forEach((part) => part.dispose());
      const mesh = new Mesh(geometry, materials.get(name));
      mesh.castShadow = ![
        "water",
        "ripple",
        "foam",
        "wellWater",
        "grass",
        "path",
        "sand",
        "earth",
        "cloud",
      ].includes(name);
      mesh.receiveShadow = name !== "cloud";
      meshes.push(mesh);
      scene.add(mesh);
    }
    groups.clear();
  }

  function dispose() {
    meshes.forEach((mesh) => mesh.geometry.dispose());
    for (const material of materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
  }

  return { box, finish, dispose };
}
