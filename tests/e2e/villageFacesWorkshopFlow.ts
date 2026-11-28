import { expect, type Page } from "@playwright/test";
import { getSolidTopology } from "../../src/geometry/solid";
import { buildSolidScene } from "../../src/scene/solidScene";
import { findTouchPoint, workshopCanvasTouch } from "./workshopCanvasTouch";
import { expectCenteredCorrect } from "./workshopResult";

type SolidKind = "cuboid" | "cube";
type Pair = readonly [string, string];
type Color = readonly [number, number, number];
type ColorFamily = "red" | "green" | "blue";
type TouchSource = Awaited<ReturnType<typeof workshopCanvasTouch>>;

// prettier-ignore
const FACE_IDS = ["fBack", "fFront", "fBottom", "fTop", "fLeft", "fRight"] as const;
const SIDE_FACES = ["fBack", "fFront", "fLeft", "fRight"] as const;
// prettier-ignore
const CUBOID_PAIRS: readonly Pair[] = [["fTop", "fBottom"], ["fRight", "fLeft"], ["fFront", "fBack"]];
// prettier-ignore
const CUBE_PAIRS: readonly Pair[] = [["fBottom", "fTop"], ["fLeft", "fRight"], ["fBack", "fFront"]];

async function solidKind(page: Page): Promise<SolidKind> {
  const marked = await page
    .locator('[data-testid="faces-lesson"][data-solid-kind]')
    .getAttribute("data-solid-kind");
  if (marked === "cube" || marked === "cuboid") return marked;
  return (await page
    .getByTestId("solid-kind-cube")
    .getAttribute("aria-pressed")) === "true"
    ? "cube"
    : "cuboid";
}

async function touchFaces(page: Page, kind: SolidKind) {
  const topology = getSolidTopology(
    kind === "cube" ? "solid-cube" : "solid-cuboid",
  );
  if (!topology.ok) throw new Error("Missing " + kind + " topology");
  const { pickables } = buildSolidScene(topology.value, {
    visibleParts: ["face"],
    opaqueFaces: false,
  });
  const touch = await workshopCanvasTouch(page, pickables, 1.05);
  return {
    source: touch,
    async pick(id: string) {
      const point = await findTouchPoint(
        touch,
        (candidate) =>
          FACE_IDS.includes(candidate as (typeof FACE_IDS)[number]),
        id,
      );
      await page.touchscreen.tap(point.x, point.y);
    },
    dispose: () => touch.cdp.detach(),
  };
}

async function sampleFaceColor(
  page: Page,
  touch: TouchSource,
  id: string,
): Promise<Color> {
  const point = await findTouchPoint(
    touch,
    (candidate) => FACE_IDS.includes(candidate as (typeof FACE_IDS)[number]),
    id,
  );
  // prettier-ignore
  const clip = { x: Math.max(0, point.x - 4), y: Math.max(0, point.y - 4), width: 8, height: 8 };
  const png = await page.screenshot({ clip });
  return page.evaluate(async (encoded) => {
    const image = new Image();
    image.src = "data:image/png;base64," + encoded;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("CANVAS_2D_UNAVAILABLE");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 200) continue;
      red += data[index];
      green += data[index + 1];
      blue += data[index + 2];
      count += 1;
    }
    if (!count) throw new Error("FACE_PIXEL_MISSING");
    return [
      Math.round(red / count),
      Math.round(green / count),
      Math.round(blue / count),
    ] as [number, number, number];
  }, png.toString("base64"));
}

function hueOf(color: Color): number {
  const [red, green, blue] = color.map((value) => value / 255);
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);
  if (delta < 0.05) return -1;
  if (max === red) return (((green - blue) / delta + 6) % 6) * 60;
  if (max === green) return ((blue - red) / delta + 2) * 60;
  return ((red - green) / delta + 4) * 60;
}
// prettier-ignore
function colorFamily(color: Color): ColorFamily {
  const max=Math.max(...color);
  if (!max || (max-Math.min(...color))/max<0.15) throw new Error("FACE_COLOR_UNSATURATED:"+color.join(","));
  const hue=hueOf(color);
  if (hue>=330 || hue<40) return "red";
  if (hue>=80 && hue<180) return "green";
  if (hue>=190 && hue<280) return "blue";
  throw new Error("FACE_COLOR_UNKNOWN:"+hue.toFixed(1)+":"+color.join(","));
}

// prettier-ignore
async function expectPairCount(activity: ReturnType<Page["locator"]>, found: number): Promise<void> {
  await expect(activity.getByTestId("faces-selection-count")).toContainText(found+"/3");
}

async function retryIfVisible(page: Page): Promise<void> {
  const retry = page.getByRole("button", { name: "다시 하기" });
  if (await retry.isVisible().catch(() => false)) await retry.tap();
}

async function solvePairs(
  page: Page,
  activity: ReturnType<Page["locator"]>,
  kind: SolidKind,
  pairs: readonly Pair[],
): Promise<readonly ColorFamily[]> {
  const target = await touchFaces(page, kind);
  const colors: ColorFamily[] = [];
  try {
    await expectPairCount(activity, 0);
    await target.pick("fTop");
    await target.pick("fFront");
    await expectPairCount(activity, 0);
    await expect(
      activity.getByRole("status", { name: "결과 확인" }),
    ).toContainText("다시 생각해 보세요");
    const retry = page.getByRole("button", { name: "다시 하기" });
    await expect(retry).toBeVisible();
    await retry.tap();
    for (const [index, pair] of pairs.entries()) {
      await target.pick(pair[0]);
      await target.pick(pair[1]);
      await expectPairCount(activity, index + 1);
      if (index === 0) {
        await target.pick(pair[0]);
        await target.pick(pair[1]);
        await expectPairCount(activity, 1);
        await retryIfVisible(page);
      }
      const first = await sampleFaceColor(page, target.source, pair[0]);
      const second = await sampleFaceColor(page, target.source, pair[1]);
      const family = colorFamily(first);
      // prettier-ignore
      expect(colorFamily(second), "same pair color family " + JSON.stringify([first, second])).toBe(family);
      colors.push(family);
    }
  } finally {
    await target.dispose();
  }
  return colors;
}

// prettier-ignore
function expectDistinctColors(colors: readonly ColorFamily[]): void {
  expect(colors).toHaveLength(3);
  expect([...new Set(colors)].sort(),"three pair color families").toEqual(["blue","green","red"]);
}

async function goToStep(page: Page, step: string): Promise<void> {
  const activity = page.locator('section[data-topic="FACES"]');
  const next = page.getByRole("button", { name: "다음 활동", exact: true });
  for (
    let attempt = 0;
    attempt < 6 && (await activity.getAttribute("data-step")) !== step;
    attempt += 1
  )
    await next.tap();
  await expect(activity).toHaveAttribute("data-step", step);
}

export async function answerFaceRelation(page: Page): Promise<void> {
  const target = await touchFaces(page, await solidKind(page));
  try {
    for (const id of SIDE_FACES) await target.pick(id);
    await expect(page.getByTestId("faces-selection-count")).toContainText(
      "4/4",
    );
  } finally {
    await target.dispose();
  }
}

export async function verifyFacesWorkshopFlow(
  page: Page,
  expectUnawarded: () => Promise<unknown>,
): Promise<void> {
  const activity = page.locator('section[data-topic="FACES"]');
  const feedback = activity.getByRole("status", { name: "결과 확인" });
  await goToStep(page, "faces-base");
  const baseExplanation = await page.getByTestId("faces-explain").innerText();
  await goToStep(page, "faces-find");
  const cuboidColors = await solvePairs(page, activity, "cuboid", CUBOID_PAIRS);
  expectDistinctColors(cuboidColors);
  const nextProblem = page.getByRole("button", {
    name: "다음 문제",
    exact: true,
  });
  await expect(nextProblem).toBeVisible();
  await nextProblem.tap();
  await expect(activity).toContainText("정육면체");
  const cubeColors = await solvePairs(page, activity, "cube", CUBE_PAIRS);
  expectDistinctColors(cubeColors);
  if (!(await feedback.isVisible())) {
    const confirm = page.getByRole("button", {
      name: "정답 확인",
      exact: true,
    });
    await expect(confirm).toBeVisible();
    await confirm.tap();
  }
  await expect(feedback).toContainText("정답입니다");
  await expectCenteredCorrect(page);
  await expectUnawarded();
  await feedback.getByRole("button", { name: "확인" }).tap();
  await goToStep(page, "faces-relations");
  const sideExplanation = await page.getByTestId("faces-explain").innerText();
  expect(sideExplanation).not.toBe(baseExplanation);
  await goToStep(page, "faces-select");
  await answerFaceRelation(page);
  await expect(feedback).toContainText("정답입니다");
  await expectCenteredCorrect(page);
  await expectUnawarded();
  await feedback.getByRole("button", { name: "확인" }).tap();
  await expect(
    page.getByRole("heading", { name: "박스 2개 획득" }),
  ).toBeVisible();
}
