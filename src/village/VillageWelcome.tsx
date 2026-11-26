import { useState } from "react";

export function VillageWelcome({ onFinish }: { onFinish: () => void }) {
  const [first, setFirst] = useState(true);
  const titleId = first
    ? "village-welcome-first-title"
    : "village-welcome-second-title";
  const descriptionId = first
    ? "village-welcome-first-description"
    : "village-welcome-second-description";

  return (
    <section
      className="village-welcome"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div>
        {first ? (
          <>
            <h2 id={titleId}>마을 소개</h2>
            <p id={descriptionId}>
              이 마을에는 크기와 모양이 다른 상자 블록으로 작품을 만드는
              공방들이 있어요. 문제를 해결하며 직육면체 박스들을 얻고 마음에
              드는 색과 그림으로 꾸며, 나만의 작품을 만들고 마을 중앙에 있는
              명예의 전당에 등록해봐요!
            </p>
          </>
        ) : (
          <>
            <h2 id={titleId}>첫 공방 안내</h2>
            <p id={descriptionId}>
              마을에는 공방이 다섯 곳 있어요. 공방에서 문제들을 해결하며
              박스들을 얻어보세요. 먼저, 정면에 보이는{" "}
              <strong>1번 ‘직육면체와 정육면체’ 공방</strong>으로 가볼까요?
              화이팅!
            </p>
          </>
        )}
        <button
          type="button"
          onClick={first ? () => setFirst(false) : onFinish}
        >
          {first ? "다음 안내" : "마을 둘러보기"}
        </button>
      </div>
    </section>
  );
}
