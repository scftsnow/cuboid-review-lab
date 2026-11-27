import { useMemo, useState } from "react";
import { buildSolidScene } from "../scene/solidScene";
import { Viewport } from "../scene/Viewport";
import type { StudyDisplay } from "../scene/studyDisplay";
import { useStudyDisplay } from "../scene/useStudyDisplay";
import { SKETCH_TOPOLOGY, VIEW } from "./sketchExercises";

export function SketchModelView({
  studyDisplay,
}: {
  studyDisplay?: StudyDisplay;
}) {
  const [viewReset, setViewReset] = useState(0);
  const solid = useMemo(
    () =>
      buildSolidScene(SKETCH_TOPOLOGY, {
        opaqueFaces: true,
        visibleParts: ["face", "edge"],
      }),
    [],
  );
  useStudyDisplay(studyDisplay, solid.scene, solid.pickables, {
    yaw: -0.25,
    scale: 1.1,
    reset: viewReset,
  });

  return (
    <section data-testid="sketch-model" aria-label="회전 가능한 직육면체">
      {studyDisplay ? null : (
        <Viewport
          key={viewReset}
          sceneId="sketch-cuboid"
          scene={solid.scene}
          camera={{ position: VIEW.direction, target: [0, 0, 0], fov: 32 }}
          ariaLabelKo="앞면, 윗면, 오른쪽 면이 보이는 직육면체 모형"
        />
      )}
      <p>모형을 밀면 다른 쪽도 볼 수 있어요.</p>
      <button type="button" onClick={() => setViewReset((value) => value + 1)}>
        처음 각도로 돌리기
      </button>
    </section>
  );
}
