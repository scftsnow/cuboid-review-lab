import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Scene,
  type Texture,
} from "three";
import { TOPICS, type TopicId } from "../lesson/topics";
import {
  FOUNTAIN_CENTER,
  FOUNTAIN_SIGN,
  workshopDoors,
} from "./villageBuildings";

const descriptions: Record<TopicId, string> = {
  SOLID: "도형을 분류하고 면·모서리·꼭짓점 찾기",
  SKETCH: "보이는 모서리와 가려진 모서리 그리기",
  FACES: "밑면·옆면과 평행·수직인 면 찾기",
  "NET-C": "정사각형 여섯 면으로 전개도 접기",
  "NET-R": "직사각형 면으로 전개도 접기",
};

const SIGN_FONT = "Galmuri11";
const disposedTextures = new WeakSet<Texture>();

export function addVillageSigns(scene: Scene) {
  const geometry = new PlaneGeometry(3.85, 0.98);
  const meshes = workshopDoors().map(({ x, z, topicId }) => {
    const topic = TOPICS[topicId];
    const map = makeSign(
      String(topic.order),
      topic.titleKo,
      descriptions[topicId],
    );
    const material = new MeshBasicMaterial({ map, toneMapped: false });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, 2.95, z + 0.43);
    scene.add(mesh);
    return mesh;
  });
  const hallGeometry = new PlaneGeometry(
    FOUNTAIN_SIGN.width,
    FOUNTAIN_SIGN.height,
  );
  const hallSign = new Mesh(
    hallGeometry,
    new MeshBasicMaterial({ map: makeHallSign(), toneMapped: false }),
  );
  const hallSignBack = new Mesh(hallGeometry, hallSign.material);
  hallSignBack.rotation.y = Math.PI;
  hallSign.add(hallSignBack);
  hallSign.position.set(
    FOUNTAIN_CENTER.x,
    FOUNTAIN_SIGN.y,
    FOUNTAIN_CENTER.z + FOUNTAIN_SIGN.zOffset,
  );
  scene.add(hallSign);
  meshes.push(hallSign);
  return () => {
    geometry.dispose();
    hallGeometry.dispose();
    disposeSigns(meshes);
  };
}

function makeHallSign() {
  return createSignTexture(768, 180, (ctx) => {
    ctx.fillStyle = "#453123";
    ctx.fillRect(0, 0, 768, 180);
    ctx.fillStyle = "#e9bd70";
    ctx.fillRect(10, 10, 748, 160);
    ctx.fillStyle = "#25483c";
    ctx.fillRect(22, 22, 724, 136);
    ctx.fillStyle = "#fff3ce";
    ctx.font = `900 104px "${SIGN_FONT}", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("작품 전시장", 384, 93, 680);
  });
}

function disposeSigns(meshes: Mesh<PlaneGeometry, MeshBasicMaterial>[]) {
  for (const mesh of meshes) {
    mesh.removeFromParent();
    const map = mesh.material.map;
    if (map) {
      disposedTextures.add(map);
      map.dispose();
    }
    mesh.material.dispose();
  }
}

function makeSign(sequence: string, title: string, description: string) {
  return createSignTexture(768, 192, (ctx) => {
    ctx.fillStyle = "#4b2f22";
    ctx.fillRect(0, 0, 768, 192);
    ctx.fillStyle = "#ebc58b";
    ctx.fillRect(12, 12, 744, 168);
    ctx.fillStyle = "#ffe4aa";
    ctx.fillRect(22, 22, 724, 148);
    ctx.fillStyle = "#33554b";
    ctx.fillRect(40, 42, 106, 106);
    ctx.fillStyle = "#fff3ce";
    ctx.font = `900 66px "${SIGN_FONT}", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sequence, 93, 97);
    ctx.textAlign = "left";
    ctx.fillStyle = "#35271f";
    ctx.font = `800 50px "${SIGN_FONT}", sans-serif`;
    ctx.fillText(title, 170, 70, 552);
    ctx.fillStyle = "#583d30";
    ctx.font = `700 31px "${SIGN_FONT}", sans-serif`;
    ctx.fillText(description, 171, 125, 548);
  });
}

function createSignTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("VILLAGE_SIGN_CANVAS_UNAVAILABLE");

  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;

  const fontSpec = `16px "${SIGN_FONT}"`;
  if (!document.fonts.check(fontSpec)) {
    void document.fonts
      .load(fontSpec)
      .then(() => {
        if (disposedTextures.has(texture)) return;
        draw(ctx);
        texture.needsUpdate = true;
      })
      .catch(() => undefined);
  }

  return texture;
}
