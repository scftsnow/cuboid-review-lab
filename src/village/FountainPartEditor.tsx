import { useEffect, useRef, useState } from "react";
import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { WorkshopPart } from "../progress/workshopParts";
import { WorkshopRewardEditor } from "./WorkshopRewardEditor";
import { createWorkshopModel } from "./workshopModel";

export function FountainPartEditor({
  parts,
  onClose,
  saveAndCloseLabel,
}: {
  parts: readonly WorkshopPart[];
  onClose: () => void;
  saveAndCloseLabel?: string;
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const [model, setModel] = useState<ReturnType<
    typeof createWorkshopModel
  > | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = surface.current;
    if (!canvas) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (error) {
      console.error("WEBGL_INIT_FAILED", "fountain-edit", error);
      setFailed(true);
      return;
    }
    const scene = new Scene();
    const camera = new PerspectiveCamera(43, 1, 0.1, 30);
    camera.position.set(1.4, 1.35, 4);
    camera.lookAt(0, 0, 0);
    const display = createWorkshopModel(scene, canvas, camera, new Vector3());
    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const width = Math.max(1, bounds.width);
      const height = Math.max(1, bounds.height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.55));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    renderer.setAnimationLoop(() => renderer.render(scene, camera));
    setModel(display);
    return () => {
      observer.disconnect();
      display.clear();
      renderer.setAnimationLoop(null);
      renderer.dispose();
    };
  }, []);

  return (
    <section className="fountain-edit" aria-label="명예의 전당 박스 꾸미기">
      <canvas ref={surface} aria-label="꾸밀 박스" />
      {model ? (
        <WorkshopRewardEditor
          model={model}
          parts={parts}
          onClose={onClose}
          saveAndCloseLabel={saveAndCloseLabel}
        />
      ) : null}
      {failed ? (
        <div className="fountain-edit-error" role="alert">
          <p>박스 꾸미기를 열지 못했어요. 닫은 뒤 다시 열어 주세요.</p>
          <button type="button" onClick={onClose}>
            {saveAndCloseLabel ? "조립으로 돌아가기" : "명예의 전당으로"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
