import { useEffect, useRef, useState } from "react";
import {
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { loadAvatar } from "../village/villageAvatar";
import type { AvatarId } from "./avatarChoices";

export function AvatarPreview({ avatarId }: { avatarId: AvatarId }) {
  const container = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load");

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    setPhase("load");
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      setPhase("error");
      return;
    }
    const canvas = renderer.domElement;
    host.append(canvas);
    const scene = new Scene();
    scene.background = new Color(0xcdddba);
    const camera = new PerspectiveCamera(35, 1, 0.1, 20);
    scene.add(new HemisphereLight(0xfff5d9, 0x859db0, 2.25));
    const sun = new DirectionalLight(0xfff4dc, 2.1);
    sun.position.set(2.4, 3.6, 4.3);
    scene.add(sun);
    let avatar: Awaited<ReturnType<typeof loadAvatar>> | undefined;
    let disposed = false;
    let frame = 0;
    let previous = 0;
    let yaw = -0.36;
    let auto = true;
    let pointer: number | null = null;
    let lastX = 0;
    const center = new Vector3();
    const extent = new Vector3();

    function resize() {
      const { width, height } = host!.getBoundingClientRect();
      camera.aspect = Math.max(1, width) / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.55));
      renderer.setSize(Math.max(1, width), Math.max(1, height), false);
      if (avatar) fit();
    }

    function fit() {
      const spread = Math.hypot(extent.x, extent.z);
      const distance = Math.max(
        extent.y * 2.15,
        (spread * 1.95) / camera.aspect,
      );
      camera.position.set(0, center.y + extent.y * 0.08, distance);
      camera.lookAt(0, center.y, 0);
    }

    function down(event: PointerEvent) {
      if (pointer !== null || event.button !== 0) return;
      pointer = event.pointerId;
      lastX = event.clientX;
      auto = false;
      canvas.setPointerCapture(event.pointerId);
    }

    function move(event: PointerEvent) {
      if (pointer !== event.pointerId) return;
      yaw += (event.clientX - lastX) * 0.015;
      lastX = event.clientX;
    }

    function up(event: PointerEvent) {
      if (pointer === event.pointerId) pointer = null;
    }

    function tick(time: number) {
      if (!avatar) return;
      const dt = previous ? Math.min((time - previous) / 1000, 0.07) : 0;
      previous = time;
      if (auto) yaw += dt * 0.55;
      avatar.root.rotation.y = yaw;
      avatar.animate(false, dt);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    resize();

    void loadAvatar(avatarId)
      .then((model) => {
        if (disposed) {
          model.dispose();
          return;
        }
        avatar = model;
        avatar.root.position.set(0, 0, 0);
        avatar.root.rotation.y = 0;
        const bounds = new Box3().setFromObject(avatar.root, true);
        bounds.getCenter(center);
        bounds.getSize(extent);
        fit();
        scene.add(avatar.root);
        setPhase("ready");
        frame = requestAnimationFrame(tick);
      })
      .catch(() => {
        if (!disposed) setPhase("error");
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      avatar?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [avatarId]);

  return (
    <div className="classroom-preview">
      <div
        ref={container}
        role="region"
        aria-label="회전 가능한 3D 캐릭터 미리보기"
        data-preview={phase}
      />
      <p>
        {phase === "ready"
          ? "밀어서 회전"
          : phase === "load"
            ? "캐릭터 불러오는 중…"
            : "미리보기를 열지 못했어요."}
      </p>
    </div>
  );
}
