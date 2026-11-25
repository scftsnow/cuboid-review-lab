import { useEffect, useRef, useState } from "react";
import { VillageJoystick } from "./VillageJoystick";
import { WorkshopActivity } from "./WorkshopActivity";
import { createVillageScene, type VillageWorld } from "./villageScene";
import "./village.css";

type Stage =
  | "loading"
  | "overview"
  | "travel"
  | "walk"
  | "room"
  | "bench-travel"
  | "study"
  | "error";

export function VillageScreen() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<VillageWorld | null>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [nearby, setNearby] = useState(false);

  useEffect(() => {
    let active = true;
    const surface = canvas.current;
    if (!surface) return;
    void createVillageScene(surface, {
      onWalk: () => setStage("walk"),
      onApproach: setNearby,
      onStudy: () => setStage("study"),
    })
      .then((scene) => {
        if (!active) {
          scene.dispose();
          return;
        }
        world.current = scene;
        setStage("overview");
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error("WEBGL_INIT_FAILED", "village", error);
        setStage("error");
      });
    return () => {
      active = false;
      world.current?.dispose();
      world.current = null;
    };
  }, []);

  const walking = stage === "walk" || stage === "room";
  const title =
    stage === "overview" ||
    stage === "loading" ||
    stage === "error" ||
    stage === "travel";
  const reducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function start() {
    if (stage !== "overview" || !world.current) return;
    setStage("travel");
    world.current.start(reducedMotion());
  }

  function openNearby() {
    if (stage === "walk" && world.current?.enterRoom()) {
      setNearby(false);
      setStage("room");
    }
    if (stage === "room") {
      setStage("bench-travel");
      if (!world.current?.openBench(reducedMotion())) setStage("room");
    }
  }

  function closeBench() {
    world.current?.closeBench();
    setStage("room");
  }

  return (
    <main className="village" data-stage={stage}>
      <canvas ref={canvas} className="village-canvas" aria-hidden="true" />
      {walking ? (
        <>
          <VillageJoystick onChange={(x, z) => world.current?.move(x, z)} />
          {nearby ? (
            <div className="village-action">
              {stage === "walk" ? <span>직육면체와 정육면체</span> : null}
              <button type="button" onClick={openNearby}>
                {stage === "walk" ? "들어가기" : "작업대 열기"}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
      {stage === "study" && world.current ? (
        <WorkshopActivity model={world.current.model} onClose={closeBench} />
      ) : null}
      {title ? (
        <div className="village-hero">
          <div className="village-title">
            <h1>박스크래프트</h1>
            {stage === "error" ? (
              <p role="alert">
                마을을 열지 못했어요. 페이지를 다시 열어 주세요.
              </p>
            ) : (
              <button
                type="button"
                disabled={stage !== "overview"}
                onClick={start}
              >
                {stage === "loading" ? "마을 불러오는 중…" : "시작하기"}
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}
