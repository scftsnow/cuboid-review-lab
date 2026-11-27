import { useEffect, useState, type ReactNode } from "react";
import { edgeKey, type EdgeStyle } from "../geometry/sketch";
import { renderLessonVisual } from "../lesson/lessonVisual";
import { SketchBoardCanvas } from "../lesson/SketchBoardCanvas";
import type { LessonProps } from "../lesson/TopicPlayer";
import type { VillageWorld } from "./villageScene";
import {
  DRAW_PROBLEMS,
  FIND_PROBLEMS,
  gradeWorkshopDrawing,
  referenceSketch,
} from "./workshopSketchExercises";
import "./workshopSketch.css";

type Model = VillageWorld["model"];
type SketchProps = LessonProps & { model: Model };

function Diagram({ model, children }: { model: Model; children: ReactNode }) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (node) return model.anchorOverlay(node);
  }, [model, node]);
  return (
    <div className="workshop-sketch-diagram" ref={setNode}>
      {children}
    </div>
  );
}

export function WorkshopSketchLesson(props: SketchProps) {
  const { model, stepId, visualTarget, onSubmit, quizId } = props;
  const [index, setIndex] = useState(0);
  if (stepId === "sketch-view") {
    return (
      <section data-testid="sketch-lesson" data-step={stepId}>
        <p>
          겨냥도는 직육면체 같은 입체도형이 어떻게 생겼는지 한눈에 볼 수 있도록
          평면에 그린 그림이에요. 보이는 모서리는 실선, 가려진 모서리는 점선으로
          그려요.
        </p>
        {renderLessonVisual(
          <Diagram model={model}>
            <SketchBoardCanvas
              positions={referenceSketch.positions}
              currentEdges={referenceSketch.answer}
              locked={referenceSketch.answer}
              disabled
              firstPointId={null}
              selectedEdgeKey={null}
              onWorkbench
              viewId={referenceSketch.id}
            />
          </Diagram>,
          visualTarget,
        )}
      </section>
    );
  }
  const mode = stepId === "sketch-fix" ? "find" : "draw";
  return (
    <section data-testid="sketch-lesson" data-step={stepId}>
      <SketchProblem
        key={index}
        index={index}
        mode={mode}
        model={model}
        visualTarget={visualTarget}
        onCorrect={() => {
          if (index < 2) setIndex(index + 1);
          else if (quizId) onSubmit({ quizId, correct: true });
        }}
      />
    </section>
  );
}

function SketchProblem({
  index,
  mode,
  model,
  visualTarget,
  onCorrect,
}: {
  index: number;
  mode: "find" | "draw";
  model: Model;
  visualTarget: HTMLElement | null | undefined;
  onCorrect: () => void;
}) {
  const finding = mode === "find";
  const find = FIND_PROBLEMS[index];
  const problem = finding ? find : DRAW_PROBLEMS[index];
  const { initial } = problem;
  const [edges, setEdges] = useState(initial);
  const [marked, setMarked] = useState<ReadonlySet<string>>(() => new Set());
  const [style, setStyle] = useState<EdgeStyle | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [solved, setSolved] = useState(false);

  function toggleEdge(id: string) {
    const next = new Set(marked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setMarked(next);
    setMessage("");
  }

  function connect(from: string, to: string) {
    setFirst(null);
    if (style === null) return;
    const id = edgeKey(from, to);
    if (id in initial) {
      setMessage("이미 그려진 모서리예요. 빠진 모서리를 이어 보세요.");
      return;
    }
    setEdges((current) => ({ ...current, [id]: style }));
    setMessage("");
  }

  function check() {
    if (finding) {
      const matches =
        marked.size === find.expected.length &&
        find.expected.every((id) => marked.has(id));
      if (!matches) {
        setMessage(
          "보이는 모서리는 실선, 가려진 모서리는 점선이에요. 잘못 그린 모서리만 모두 골라 보세요.",
        );
        return;
      }
    } else {
      const grade = gradeWorkshopDrawing(problem, edges);
      if (!grade.ok) {
        setMessage(
          grade.extra.length > 0
            ? "모서리가 아닌 선이 있어요. 다시 그리기로 지운 뒤 이어 보세요."
            : grade.missing.length > 0
              ? "아직 빠진 모서리가 있어요. 꼭짓점을 더 이어 보세요."
              : "실선과 점선을 다시 확인하고, 같은 꼭짓점을 올바른 선으로 이어 보세요.",
        );
        return;
      }
    }
    if (index === 2) onCorrect();
    else {
      setSolved(true);
      setMessage("맞았어요!");
    }
  }

  return (
    <>
      <p className="workshop-sketch-number">문제 {index + 1} / 3</p>
      <p>
        {finding
          ? "실선과 점선이 잘못 그려진 모서리를 모두 눌러 보세요."
          : "실선이나 점선을 고른 뒤, 한 꼭짓점에서 다른 꼭짓점까지 끌어서 빠진 모서리를 그려 보세요."}
      </p>
      {renderLessonVisual(
        <Diagram model={model}>
          <SketchBoardCanvas
            positions={problem.positions}
            viewId={problem.id}
            currentEdges={edges}
            locked={finding ? {} : initial}
            markedEdges={finding ? marked : undefined}
            disabled={solved}
            firstPointId={first}
            selectedEdgeKey={null}
            onEdgeClick={finding ? toggleEdge : undefined}
            showPoints={!finding}
            onConnect={
              finding || solved || style === null ? undefined : connect
            }
            onPointClick={
              finding || solved || style === null
                ? undefined
                : (id) => {
                    if (first && first !== id) connect(first, id);
                    else setFirst(first === id ? null : id);
                  }
            }
            dragStyle={style ?? undefined}
            onWorkbench
          />
        </Diagram>,
        visualTarget,
      )}
      {!finding && !solved ? (
        <div
          className="sketch-style-controls"
          role="group"
          aria-label="선 종류"
        >
          {(["solid", "dashed"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              data-testid="sketch-line-style"
              data-style={choice}
              aria-pressed={style === choice}
              onClick={() => {
                setStyle(choice);
                setFirst(null);
              }}
            >
              {choice === "solid" ? "실선" : "점선"}
            </button>
          ))}
          <button
            type="button"
            disabled={edges === initial}
            onClick={() => {
              setEdges(initial);
              setFirst(null);
              setMessage("");
            }}
          >
            다시 그리기
          </button>
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {solved ? (
        <button type="button" className="workbench-primary" onClick={onCorrect}>
          다음 문제
        </button>
      ) : (
        <button
          type="button"
          className="workbench-primary"
          data-testid="sketch-submit"
          disabled={finding ? marked.size === 0 : style === null}
          onClick={check}
        >
          정답 확인
        </button>
      )}
    </>
  );
}
