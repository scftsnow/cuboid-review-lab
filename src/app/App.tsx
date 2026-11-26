import { useState, type ReactElement } from "react";
import { buildLessons, progressStore } from "../lesson/lessonRuntime";
import TopicPlayer from "../lesson/TopicPlayer";
import { findTopic, TOPIC_ORDER, type TopicId } from "../lesson/topics";
import Gallery from "../map/Gallery";
import WorldMap, { type TopicSummary as MapSummary } from "../map/WorldMap";
import * as store from "../progress/store";

type Screen =
  | { kind: "map" }
  | { kind: "topic"; topicId: TopicId; stepId?: string }
  | { kind: "gallery"; galleryKind: "cube" | "cuboid" };
type MapView = { topics: MapSummary[]; notice: string | null };

const INVALID_ROUTE_NOTICE =
  "선택한 장소를 열 수 없습니다. 지도에서 다시 골라 주세요.";
const MAP_REFRESH_NOTICE =
  "저장된 진행을 다시 읽지 못했습니다. 지금 화면 상태로 계속합니다.";

function safeNotice(): string | null {
  try {
    return store.getNotice();
  } catch {
    return null;
  }
}

function readMapView(): MapView {
  let stored: store.TopicSummary[];
  let notice: string | null;
  try {
    stored = store.getTopicSummaries();
    notice = store.getNotice();
  } catch {
    stored = [];
    notice = safeNotice() ?? MAP_REFRESH_NOTICE;
  }
  return {
    topics: TOPIC_ORDER.map((topicId, index) => {
      const found = stored.find((summary) => summary.id === topicId);
      return {
        id: topicId,
        labelKo: found?.labelKo ?? findTopic(topicId)?.titleKo ?? topicId,
        sequence: found?.sequence ?? index + 1,
        completed: found?.completed ?? false,
      };
    }),
    notice,
  };
}

function topicSpecFor(topicId: TopicId) {
  const topic = findTopic(topicId);
  if (topic === null) return null;
  return {
    id: topic.id,
    steps: [...topic.stepIds],
    requiredQuizIds: topic.quizzes.map((quiz) => quiz.id),
    stepQuizIds: Object.fromEntries(
      topic.quizzes.map((quiz) => [quiz.stepId, quiz.id]),
    ),
  };
}

export function App(): ReactElement {
  const [screen, setScreen] = useState<Screen>({ kind: "map" });
  const [view, setView] = useState<MapView>(readMapView);
  const topics = view.topics;
  const notice = view.notice;

  function setNoticeText(value: string | null): void {
    setView((current) => ({ ...current, notice: value }));
  }

  function showMap(value: string | null = safeNotice()): void {
    setNoticeText(value);
    setScreen({ kind: "map" });
  }

  function returnToMap(): void {
    setView(readMapView());
    setScreen({ kind: "map" });
  }

  function openTopic(topicId: string): void {
    const topic = findTopic(topicId);
    if (topic === null) {
      showMap(INVALID_ROUTE_NOTICE);
      return;
    }
    try {
      const summary = store.getTopicSummary(topic.id);
      const stepId = topic.stepIds.find((id) => id === summary.stepId);
      if (stepId === undefined) {
        showMap(INVALID_ROUTE_NOTICE);
        return;
      }
      setNoticeText(safeNotice());
      setScreen({ kind: "topic", topicId: topic.id, stepId });
    } catch {
      showMap(INVALID_ROUTE_NOTICE);
    }
  }

  function openGallery(): void {
    let galleryKind: "cube" | "cuboid" = "cube";
    try {
      if (store.getExhibit("cuboid") !== null) galleryKind = "cuboid";
      setNoticeText(safeNotice());
    } catch {
      setNoticeText(INVALID_ROUTE_NOTICE);
    }
    setScreen({ kind: "gallery", galleryKind });
  }

  let content: ReactElement;
  if (screen.kind === "topic") {
    // prettier-ignore
    content = (<TopicPlayer topicId={screen.topicId} resumeStepId={screen.stepId} topicSpec={topicSpecFor(screen.topicId)} store={progressStore} lessons={buildLessons(screen.topicId)} onReturnToMap={returnToMap} />);
  } else if (screen.kind === "gallery") {
    content = (
      <Gallery galleryKind={screen.galleryKind} onBackToMap={returnToMap} />
    );
  } else {
    // prettier-ignore
    content = (<WorldMap topics={topics} onOpenTopic={openTopic} onOpenGallery={openGallery} />);
  }

  return (
    <main className="app">
      {notice === null ? null : (
        <p className="app__notice" data-testid="storage-notice" role="alert">
          {notice}
        </p>
      )}
      {content}
    </main>
  );
}

export default App;
