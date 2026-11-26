import { expect, test, type CDPSession, type Page } from "@playwright/test";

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
  await walkTo(page, cdp, "들어가기");
  await walkTo(page, cdp, "작업대 열기");
}

test("1번 공방에서 네 도형을 분류하고 부위와 개수를 푼다", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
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

  // C2–C5: a wrong choice keeps the question, and each correct choice advances automatically.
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
  const answers = ["직육면체", "정육면체", "그 외", "그 외"];
  for (const [index, answer] of answers.entries()) {
    await expect(heading(page, "새 도형 분류하기")).toBeVisible();
    await expect(
      page.getByText(`문제 ${index + 1} / 4`, { exact: true }),
    ).toBeVisible();
    if (index >= 2)
      await page.screenshot({
        path: info.outputPath(`shape-${index + 1}.png`),
      });
    await choices.getByRole("button", { name: answer, exact: true }).tap();
    await expect(
      page.getByText("✓ 정답입니다!", { exact: true }),
    ).toBeVisible();
  }

  // C6: one genuine surface tap changes its rendered color and selection count.
  await expect(heading(page, "구성 요소 알아보기")).toBeVisible();
  await expect(button(page, "다음 활동")).toHaveCount(0);
  const partTabs = page.getByRole("group", { name: "구성 요소 고르기" });
  const clip = { x: 140, y: 170, width: 460, height: 440 };
  const before = await page.screenshot({ clip });
  await page.touchscreen.tap(335, 400);
  await expect(
    partTabs.getByRole("button", { name: "면 1/6", exact: true }),
  ).toBeVisible();
  const after = await page.screenshot({ clip });
  expect(Buffer.compare(before, after)).not.toBe(0);

  for (const [kind, total] of [
    ["면", 6],
    ["모서리", 12],
    ["꼭짓점", 8],
  ] as const) {
    await partTabs.getByRole("button", { name: new RegExp(`^${kind} `) }).tap();
    const parts = page.getByRole("group", { name: `${kind} 선택` });
    await expect(parts.getByRole("button")).toHaveCount(total);
    for (const part of await parts.getByRole("button").all()) {
      if ((await part.getAttribute("aria-pressed")) === "false")
        await part.tap();
    }
    if (kind !== "꼭짓점") {
      await expect(
        page.getByText(`${kind} ${total}개를 모두 찾았어요!`, { exact: false }),
      ).toBeVisible();
      await expect(heading(page, "구성 요소 알아보기")).toBeVisible();
    }
  }
  await expect(
    page.getByText("정답입니다! 구성 요소를 모두 찾았어요.", { exact: false }),
  ).toBeVisible();

  // C7: counts are numeric inputs and the correct three counts are required.
  await expect(heading(page, "구성 요소 찾아 세기")).toBeVisible();
  await page.setViewportSize({ width: 970, height: 593 });
  await expect(partTabs).toHaveCount(0);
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
  await button(page, "확인").tap();
  await expect(heading(page, "도형 부품 만들기")).toBeVisible();
});
