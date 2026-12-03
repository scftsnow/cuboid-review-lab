import { NET_DRAWING_INSTRUCTION } from "./workshopNetDrawing";

const stepPrompts: Readonly<Record<string, string>> = {
  intro: `전개도는 입체도형의 면을 평면에 펼쳐 놓은 그림이에요. ${NET_DRAWING_INSTRUCTION}`,
  observe:
    "전개도는 상자를 펼쳐 놓은 모양이에요. 아래 막대를 천천히 움직여 펼친 면들이 상자가 되는 모습을 봐요.",
  predict:
    "어떤 면끼리 마주 볼지 먼저 예상해 보세요. 그런 다음 막대를 오른쪽으로 움직여 확인해요.",
  correspond:
    "펼친 그림에서 면이나 모서리를 누르고 ‘접어 보기’를 눌러 보세요. 접힌 상자에서 같은 부분이 색으로 표시돼요.",
  fix: "펼친 그림에서 따로 떨어진 면을 누른 뒤, 다른 면과 변 전체가 맞닿는 자리를 눌러요. ‘접어 보기’에서 올바르게 접혔는지 확인해요.",
  complete:
    "아래 도형을 접으려면 면이 한 장 더 필요해요. 알맞은 크기의 면을 고르고 모눈에서 붙일 자리를 누르세요.",
  build:
    "면 여섯 장을 골라 모눈에 붙여 보세요. 면이 겹치지 않고 상자 하나로 접히면 제출하세요.",
};

export function netStepPrompt(
  stepId: string,
  kind: "cube" | "cuboid",
  automatic = false,
): string {
  const step = stepId.split("-").at(-1) ?? "";
  const prompt =
    step === "build" && automatic
      ? "면 여섯 장을 골라 모눈에 붙여 보세요. 여섯 장을 놓으면 상자로 접히는지 바로 확인해요."
      : (stepPrompts[step] ?? "");
  if (step !== "intro" && step !== "observe" && step !== "build") return prompt;
  const faces =
    kind === "cube"
      ? "정육면체는 크기가 같은 정사각형 여섯 장으로 만들어요."
      : "직육면체는 마주 보는 두 면의 크기가 같아요. 같은 크기의 면끼리 짝지어 보세요.";
  return `${prompt} ${faces}`;
}

const noticeMessages: Readonly<Record<string, string>> = {
  INVALID_LAYOUT_INPUT: "전개도를 다시 열어 주세요.",
  LOCKED_FACE: "이미 놓인 이 면은 움직일 수 없어요.",
  NO_FACE_INVENTORY: "아직 남아 있는 면을 먼저 골라 주세요.",
  UNKNOWN_PART_ID: "모눈에서 면을 다시 골라 주세요.",
};

export function netBoardNotice(code: string): string {
  return noticeMessages[code] ?? "면을 다시 골라 주세요.";
}
