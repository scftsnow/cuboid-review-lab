import { useState } from "react";

const introduction = [
  {
    id: "first",
    title: "마을 소개",
    description: (
      <>
        이 마을에는 크기와 모양이 다른 상자 블록으로 작품을 만드는 공방들이
        있어요.
      </>
    ),
  },
  {
    id: "second",
    title: "작품 만들기",
    description: (
      <>
        공방에서 문제를 해결하며 직육면체 박스를 얻어 보세요. 마음에 드는 색과
        그림으로 박스를 꾸며 나만의 작품을 만들고, 마을 중앙의 명예의 전당에
        등록해 봐요!
      </>
    ),
  },
  {
    id: "third",
    title: "첫 공방 안내",
    description: (
      <>
        마을에는 공방이 다섯 곳 있어요. 먼저, 분수대 뒤쪽의{" "}
        <strong>1번 ‘직육면체와 정육면체’ 공방</strong>으로 가볼까요? 화이팅!
      </>
    ),
  },
];

export function VillageWelcome({ onFinish }: { onFinish: () => void }) {
  const [index, setIndex] = useState(0);
  const page = introduction[index];
  const last = index === introduction.length - 1;
  const titleId = `village-welcome-${page.id}-title`;
  const descriptionId = `village-welcome-${page.id}-description`;

  return (
    <section
      className="village-welcome"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div>
        <h2 id={titleId}>{page.title}</h2>
        <p id={descriptionId}>{page.description}</p>
        <button
          type="button"
          onClick={last ? onFinish : () => setIndex(index + 1)}
        >
          {last ? "마을 둘러보기" : "다음"}
        </button>
      </div>
    </section>
  );
}
