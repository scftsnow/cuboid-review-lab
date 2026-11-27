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
    return "빠진 선을 이어 주세요: " + grade.missing.join(", ");
  if (reason === "SKETCH_EXTRA_EDGE")
    return "문제에 없는 선을 지워 주세요: " + grade.extra.join(", ");
  if (reason === "WRONG_EDGE_STYLE")
    return "실선과 점선을 다시 확인하세요: " + grade.wrongStyle.join(", ");
  if (reason === "SKETCH_OK")
    return "가시 모서리는 실선, 가려진 모서리는 점선입니다.";
  return "입력을 확인해 주세요: " + reason;
}
