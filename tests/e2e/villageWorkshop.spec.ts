import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { workshopPartIds } from "../../src/village/workshopSolids";
import { verifyWorkshopPartTouches } from "./workshopPartTouch";

test.use({
  reducedMotion: "reduce",
  deviceScaleFactor: 1,
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Uses Chromium CDP to hold the touch joystick.",
);

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
async function centeredExplanation(page: Page, text: string) {
  const explanation = page.locator(".feedback-explanation");
  await expect(explanation).toHaveText(text);
  await expect(explanation).toHaveCSS("text-align", "center");
}

async function expectWelcomeNotice(page: Page, title: string, body: string) {
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  await expect(dialog).toBeVisible();
  await expect(heading(page, title)).toBeVisible();
  await expect(dialog.locator("p")).toHaveText(body);
  await expect(
    page.getByRole("group", { name: "이동 조이스틱", exact: true }),
  ).toHaveCount(0);
}

async function walkTo(page: Page, cdp: CDPSession, action: string) {
  const stick = page.getByRole("group", { name: "이동 조이스틱" });
  await expect(stick).toBeVisible();
  const rect = (await stick.boundingBox())!;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - 42 }],
    });
    await button(page, action).waitFor({ timeout: 55_000 });
  } finally {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  await button(page, action).tap();
}

async function openStudentWorkshop(page: Page) {
  const className = `공${Date.now().toString(36).slice(-7)}`;
  await page.addInitScript(
    (ids: string[]) => {
      localStorage.setItem(
        "boxcraft.workshop.found-parts.v1",
        JSON.stringify(ids),
      );
    },
    [...workshopPartIds],
  );
  const classroom = await page.request.post("/api/classroom/create", {
    data: { className, name: "모래", avatarId: "robot" },
  });
  await expect(classroom).toBeOK();
  await page.goto("/student/");
  await button(page, "시작하기").tap({ timeout: 35_000 });
  const classroomInput = page.getByLabel("학급 이름", { exact: true });
  await classroomInput.fill("가나다라마바사아자");
  await button(page, "다음").tap();
  await expect(page.getByRole("alert")).toContainText("8자까지");
  await classroomInput.fill(className);
  await button(page, "다음").tap();
  const nameInput = page.getByLabel("이름", { exact: true });
  await nameInput.fill("가나다라마바사아자");
  await button(page, "선택").tap();
  await expect(page.getByRole("alert")).toContainText("8자까지");
  await nameInput.fill("모래");
  await button(page, "선택").tap();
  await expect(page.getByRole("alert")).toContainText("같은 이름");
  await nameInput.fill("별빛");
  await button(page, "선택").tap();
  const cdp = await page.context().newCDPSession(page);
  await expectWelcomeNotice(
    page,
    "마을 소개",
    "이 마을에는 크기와 모양이 다른 상자 블록으로 작품을 만드는 공방들이 있어요. 문제를 해결하며 직육면체 박스들을 얻고 마음에 드는 색과 그림으로 꾸며, 나만의 작품을 만들고 마을 중앙에 있는 명예의 전당에 등록해봐요!",
  );
  await expect(button(page, "마을 둘러보기")).toHaveCount(0);
  await expect(heading(page, "첫 공방 안내")).toHaveCount(0);
  await button(page, "다음 안내").tap();
  await expectWelcomeNotice(
    page,
    "첫 공방 안내",
    "마을에는 공방이 다섯 곳 있어요. 공방에서 문제들을 해결하며 박스들을 얻어보세요. 먼저, 정면에 보이는 1번 ‘직육면체와 정육면체’ 공방으로 가볼까요? 화이팅!",
  );
  await expect(page.locator(".village-welcome strong")).toHaveText(
    "1번 ‘직육면체와 정육면체’ 공방",
  );
  await expect(button(page, "다음 안내")).toHaveCount(0);
  await button(page, "마을 둘러보기").tap();
  await walkTo(page, cdp, "들어가기");
  await walkTo(page, cdp, "작업대 열기");
}

test("1번 공방에서 네 도형을 분류하고 부위와 개수를 푼다", async ({
  page,
}, info) => {
  test.setTimeout(600_000);
  await openStudentWorkshop(page);

  // C1: the cuboid is explained, displayed and listed first.
  const examples = page.getByRole("group", { name: "도형 바꾸기" });
  await expect(examples.getByRole("button")).toHaveText([
    "직육면체",
    "정육면체",
  ]);
  await expect(button(page, "직육면체")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const descriptions = page.locator(".workbench-controls p");
  await expect(descriptions.first()).toHaveText(/^직육면체는/);
  await expect(descriptions.nth(1)).toHaveText(/^정육면체는/);
  await button(page, "다음 활동").tap();

  // C2–C5: wrong choices stay; the cube needs both valid names before advancing.
  const choices = page.getByRole("group", { name: "정답 고르기" });
  await expect(choices.getByRole("button")).toHaveText([
    "직육면체",
    "정육면체",
    "그 외",
  ]);
  await expect(examples).toHaveCount(0);
  await expect(button(page, "분류 제출")).toHaveCount(0);
  await choices.getByRole("button", { name: "그 외" }).tap();
  await expect(
    page.getByText("도형을 다시 살펴보고 골라 보세요."),
  ).toBeVisible();
  await expect(heading(page, "새 도형 분류하기")).toBeVisible();
  await expect(page.getByText("문제 1 / 4", { exact: true })).toBeVisible();
  await choices.getByRole("button", { name: "직육면체", exact: true }).tap();
  await centeredExplanation(page, "직사각형 여섯 면이에요.");
  await expect(page.getByText("✓ 정답입니다!", { exact: true })).toBeVisible();

  await expect(page.getByText("문제 2 / 4", { exact: true })).toBeVisible();
  const cubeAnswer = choices.getByRole("button", {
    name: "정육면체",
    exact: true,
  });
  await cubeAnswer.tap();
  await expect(cubeAnswer).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText("알맞은 이름을 하나 더 골라요.", { exact: true }),
  ).toBeVisible();
  await cubeAnswer.tap();
  await expect(
    page.getByText("알맞은 이름을 하나 더 골라요.", { exact: true }),
  ).toBeVisible();
  await choices.getByRole("button", { name: "그 외", exact: true }).tap();
  await expect(
    page.getByText("도형을 다시 살펴보고 골라 보세요.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("문제 2 / 4", { exact: true })).toBeVisible();
  const cuboidAnswer = choices.getByRole("button", {
    name: "직육면체",
    exact: true,
  });
  await cuboidAnswer.tap();
  await expect(cubeAnswer).toHaveAttribute("aria-pressed", "true");
  await expect(cuboidAnswer).toHaveAttribute("aria-pressed", "true");
  await centeredExplanation(
    page,
    "모든 면이 같은 정사각형이라 정육면체이자 직육면체예요.",
  );

  for (const [problem, explanation] of [
    [3, "직사각형 여섯 면이 아니에요."],
    [4, "삼각형 면이 있는 기둥이에요."],
  ] as const) {
    await expect(
      page.getByText(`문제 ${problem} / 4`, { exact: true }),
    ).toBeVisible();
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.screenshot({ path: info.outputPath(`shape-${problem}.png`) });
    await choices.getByRole("button", { name: "그 외", exact: true }).tap();
    await centeredExplanation(page, explanation);
  }

  // C6: all 26 parts come from direct 3D touches in face, edge, vertex order.
  await expect(heading(page, "구성 요소 알아보기")).toBeVisible();
  await expect(button(page, "다음 활동")).toHaveCount(0);
  await verifyWorkshopPartTouches(page);

  // C7: counts are numeric inputs and the correct three counts are required.
  await expect(heading(page, "구성 요소 찾아 세기")).toBeVisible();
  await page.setViewportSize({ width: 970, height: 593 });
  const fields = page.getByRole("form", { name: "구성 요소 개수 입력" });
  await expect(fields.getByRole("textbox")).toHaveCount(3);
  for (const [kind, value] of [
    ["면", "5"],
    ["모서리", "12"],
    ["꼭짓점", "8"],
  ]) {
    const input = fields.getByRole("textbox", { name: kind, exact: true });
    await expect(input).toBeVisible();
    await input.fill(value);
  }
  await button(page, "세기 제출").tap();
  await expect(
    page.getByText("다시 생각해 보세요", { exact: true }),
  ).toBeVisible();
  await expect(button(page, "확인")).toHaveCount(0);
  await button(page, "다시 하기").tap();
  await fields.getByRole("textbox", { name: "면", exact: true }).fill("6");
  await button(page, "세기 제출").tap();
  await expect(page.getByText("정답입니다", { exact: true })).toBeVisible();
  await centeredExplanation(
    page,
    "직육면체는 면 6개, 모서리 12개, 꼭짓점 8개가 있어요.",
  );
  await expect(button(page, "확인")).toBeVisible();
  await button(page, "확인").tap();
  await expect(heading(page, "도형 부품 만들기")).toBeVisible();
});
