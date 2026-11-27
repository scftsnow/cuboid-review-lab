import { useEffect, useRef, useState } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import { TOPICS, type TopicId } from "../lesson/topics";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { FountainAssembly } from "./FountainAssembly";
import { FountainHall } from "./FountainHall";
import { readFountainGuidance } from "./VillageFountainGuide";
import { VillageJoystick } from "./VillageJoystick";
import { VillageWelcome } from "./VillageWelcome";
import { WorkshopActivity } from "./WorkshopActivity";
import { WorkshopTopicActivity } from "./WorkshopTopicActivity";
import {
  createVillageScene,
  type WorkshopApproach,
  type VillageWorld,
} from "./villageScene";
import "./village.css";
import "./workshopCelebrations.css";

type Stage =
  | "loading"
  | "overview"
  | "travel"
  | "walk"
  | "room"
  | "bench-travel"
  | "study"
  | "assembly"
  | "hall"
  | "error";

export function VillageScreen({
  session,
  onRequestStart,
}: { session?: ClassroomSession; onRequestStart?: () => void } = {}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<VillageWorld | null>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [approach, setApproach] = useState<WorkshopApproach>(null);
  const [activeTopic, setActiveTopic] = useState<TopicId | null>(null);
  const [welcomeDone, setWelcomeDone] = useState(false);
  const memberId = session?.role === "student" ? session.id : undefined;
  const rewards = readWorkshopRewardLedger(memberId);
  useEffect(() => {
    let active = true;
    const surface = canvas.current;
    if (!surface) return;
    void createVillageScene(surface, {
      onWalk: () => setStage("walk"),
      onApproach: setApproach,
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

  useEffect(() => {
    const current = world.current;
    if (!session || !current || stage !== "overview") return;
    void current
      .join(session)
      .then(() => {
        if (world.current !== current) return;
        setStage("travel");
        current.start(
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        );
      })
      .catch((error: unknown) => {
        if (world.current !== current) return;
        console.error("CLASSROOM_AVATAR_INIT_FAILED", error);
        setStage("error");
      });
  }, [session, stage]);
  const walking = stage === "walk" || stage === "room";
  const showWelcome =
    stage === "walk" && session?.role === "student" && !welcomeDone;
  const guidance = readFountainGuidance({
    rewardCount: rewards.count,
    acquiredRewardIds: rewards.rewardIds,
    approach: approach?.kind === "fountain" ? { kind: "fountain" } : null,
    viewerRole: session?.role ?? "solo",
  });
  const canAssemble = stage === "walk" && guidance.action === "assembly";
  const canViewHall = stage === "walk" && guidance.action !== null;
  const title = ["overview", "loading", "error", "travel"].includes(stage);
  const reducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doorAction = stage === "walk" && approach?.kind === "door";
  const benchAction = stage === "room" && approach?.kind === "bench";
  const actionTitle =
    doorAction && approach?.kind === "door"
      ? `${TOPICS[approach.topicId].order}번 · ${TOPICS[approach.topicId].titleKo}`
      : benchAction
        ? "작업대"
        : null;
  function start() {
    if (stage !== "overview" || !world.current || session) return;
    if (onRequestStart) {
      onRequestStart();
      return;
    }
    setStage("travel");
    world.current.start(reducedMotion());
  }
  function openFountain(target: "assembly" | "hall") {
    if (target === "assembly" ? canAssemble : canViewHall) setStage(target);
  }
  function closeFountain() {
    setStage("walk");
  }
  function openNearby() {
    const current = world.current;
    if (!current) return;
    if (doorAction && approach?.kind === "door") {
      const entered = current.enterRoom();
      if (!entered) return;
      setApproach(null);
      setActiveTopic(entered);
      setStage("room");
      return;
    }
    if (benchAction) {
      setStage("bench-travel");
      if (!current.openBench(reducedMotion())) setStage("room");
    }
  }

  function closeBench() {
    world.current?.closeBench();
    setStage("room");
  }
  function leaveRoom() {
    const current = world.current;
    if (!current) return;
    if (stage === "study") current.closeBench();
    if (!current.leaveRoom()) return;
    setApproach(null);
    setActiveTopic(null);
    setStage("walk");
  }
  const workshopProps =
    stage === "study" && world.current
      ? { model: world.current.model, onClose: closeBench }
      : null;
  const fountainProps =
    session === undefined ? null : { session, onClose: closeFountain };
  return (
    <main className="village" data-stage={stage}>
      <canvas ref={canvas} className="village-canvas" aria-hidden="true" />
      {walking && !showWelcome ? (
        <>
          <VillageJoystick onChange={(x, z) => world.current?.move(x, z)} />
          {!doorAction && !benchAction ? (
            <p className="village-entry-hint" data-testid="fountain-guide">
              {stage === "walk" && session?.role === "student"
                ? `모은 부품 ${rewards.count}/7 · `
                : ""}
              {stage === "walk" && guidance.label
                ? guidance.label
                : stage === "walk"
                  ? "가운데 길 끝의 공방 문 앞으로 가세요."
                  : "안쪽 작업대 앞으로 가세요."}
            </p>
          ) : null}
          {actionTitle || stage === "room" || canViewHall ? (
            <div className="village-action">
              {actionTitle ? <span>{actionTitle}</span> : null}
              {actionTitle ? (
                <button type="button" onClick={openNearby}>
                  {doorAction ? "들어가기" : "작업대 열기"}
                </button>
              ) : null}
              {canAssemble && (
                <button type="button" onClick={() => openFountain("assembly")}>
                  조립 시작
                </button>
              )}
              {canViewHall && (
                <button type="button" onClick={() => openFountain("hall")}>
                  명예의 전당 열기
                </button>
              )}
              {stage === "room" ? (
                <button type="button" onClick={leaveRoom}>
                  방 나가기
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {showWelcome ? (
        <VillageWelcome onFinish={() => setWelcomeDone(true)} />
      ) : null}
      {workshopProps && activeTopic ? (
        activeTopic === "SOLID" ? (
          <WorkshopActivity {...workshopProps} />
        ) : (
          <WorkshopTopicActivity {...workshopProps} topicId={activeTopic} />
        )
      ) : null}
      {stage === "assembly" && fountainProps ? (
        <FountainAssembly parts={rewards.parts} {...fountainProps} />
      ) : stage === "hall" && fountainProps ? (
        <FountainHall {...fountainProps} />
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
                disabled={stage !== "overview" || !!session}
                onClick={start}
              >
                {stage === "loading" || (stage === "overview" && session)
                  ? "마을 불러오는 중…"
                  : "시작하기"}
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}
