import type { SketchEdgeMap, SketchGrade } from "../geometry/sketch";

export function reasonFor(grade: SketchGrade, edges: SketchEdgeMap): string {
  if (grade.reasons.length > 0) return grade.reasons[0];
  if (Object.keys(edges).length === 0) return "SKETCH_EMPTY_ANSWER";
  if (grade.missing.length > 0) return "SKETCH_MISSING_EDGE";
  if (grade.extra.length > 0) return "SKETCH_EXTRA_EDGE";
  if (grade.wrongStyle.length > 0) return "WRONG_EDGE_STYLE";
  return "SKETCH_OK";
}

export function hintFor(reason: string, grade: SketchGrade): string {
  if (reason === "SKETCH_EMPTY_ANSWER")
    return "두 점을 눌러 선을 하나 이상 그어 주세요.";
  if (reason === "SKETCH_MISSING_EDGE")
    return `모서리 ${grade.missing.length}개가 빠졌어요. 앞면부터 살피고, 상자 뒤에 가려진 모서리까지 이어 보세요.`;
  if (reason === "SKETCH_EXTRA_EDGE")
    return "상자의 모서리가 아닌 선이 있어요. 면을 가로지르는 선이 있는지 살펴보고 지워 보세요.";
  if (reason === "WRONG_EDGE_STYLE")
    return "실선과 점선을 다시 확인하세요. 뒤쪽 아래 왼쪽 꼭짓점에 모이는 세 모서리만 점선이에요.";
  return "모서리의 양 끝을 다시 확인해 주세요.";
}
