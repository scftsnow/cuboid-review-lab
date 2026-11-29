import {
  expect,
  type CDPSession,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  isValidProgressMemberId,
  progressStorageKey,
} from "../../src/progress/progressStorageKey";
import {
  acknowledge,
  foldSignature,
  slideTo,
  type Topic,
} from "./netBrowserActions";
import { expectCenteredCorrect, workshopResult } from "./workshopResult";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import { buildNetMatchChallenges } from "../../src/lesson/workshopNetMatch";
import { foldNetLayout } from "../../src/geometry/netFold";
type Exhibits = Record<string, unknown>;
type ClassroomEntry = {
  className: string;
  token: string;
  name: string;
  avatarId: string;
};
type LineStyle = "solid" | "dashed";
type Point = { x: number; y: number };
const CLASSROOM_STUDENT_ENTRY_KEY = "boxcraft.classroom.student.v1";
const NET_MEMBER_ID_INVALID = "NET_MEMBER_ID_INVALID";
const NET_MEMBER_SESSION_UNAVAILABLE = "NET_MEMBER_SESSION_UNAVAILABLE";
// prettier-ignore
function requireMemberId(value: unknown): string { if (!isValidProgressMemberId(value)) throw new Error(NET_MEMBER_ID_INVALID); return value; }
// prettier-ignore
async function readClassroomEntry(page: Page): Promise<ClassroomEntry | null> { return page.evaluate((key) => { const raw=localStorage.getItem(key); if(raw===null)return null; try{const value:unknown=JSON.parse(raw); if(!value||typeof value!=="object")return null; const entry=value as Partial<ClassroomEntry>; if(typeof entry.className!=="string"||typeof entry.token!=="string"||typeof entry.name!=="string"||typeof entry.avatarId!=="string")return null; return {className:entry.className,token:entry.token,name:entry.name,avatarId:entry.avatarId};}catch{return null;} }, CLASSROOM_STUDENT_ENTRY_KEY); }
// prettier-ignore
export async function activeMemberId(page: Page): Promise<string> { const entry=await readClassroomEntry(page); if(!entry)throw new Error(NET_MEMBER_SESSION_UNAVAILABLE); const response=await page.request.post("/api/classroom/join",{data:entry}); if(!response.ok())throw new Error(NET_MEMBER_SESSION_UNAVAILABLE); const session=(await response.json()) as {id?:unknown;token?:unknown}; if(session.token!==entry.token||!isValidProgressMemberId(session.id))throw new Error(NET_MEMBER_SESSION_UNAVAILABLE); return session.id; }
// prettier-ignore
export async function readExhibits(page: Page, memberId?: string): Promise<Exhibits> { const member=requireMemberId(memberId??(await activeMemberId(page))); const raw=await page.evaluate((key)=>localStorage.getItem(key)??"",progressStorageKey(member)); if(!raw)return {}; return (JSON.parse(raw) as {exhibits?:Exhibits}).exhibits??{}; }
async function observeExamples(page: Page): Promise<void> {
  const panel = page.locator("aside.workbench-panel");
  const view = page.locator(".fold-view");
  const signatures = new Set<string>();
  for (let index = 0; index < 3; index += 1) {
    const next = panel.getByRole("button", {
      name: index < 2 ? "다음 도형" : "다음 활동",
    });
    await expect(next).toBeDisabled();
    await expect(view).toHaveAttribute("data-fold-state", "flat");
    const flat = await foldSignature(page);
    const slider = panel.getByTestId("fold-slider");
    const box = await slider.boundingBox();
    if (!box) throw new Error("Missing fold slider");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(view).toHaveAttribute("data-fold-state", "folding");
    expect(await foldSignature(page)).not.toBe(flat);
    await slideTo(page, true);
    await expect(view).toHaveAttribute("data-fold-state", "closed");
    signatures.add(flat);
    await next.tap();
  }
  expect(signatures.size).toBe(3);
}

async function expectInViewport(locator: Locator): Promise<void> {
  const count = await locator.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1)
    await expect(locator.nth(index)).toBeInViewport({ ratio: 1 });
}
// prettier-ignore
async function expectGuidedClassifier(page: Page, prefix: string): Promise<void> { const question=page.locator("[data-net-classify-question]"); await expect(question).toContainText(`이 전개도를 접으면 ${prefix === "net-c" ? "정육면체" : "직육면체"}가 될까요?`); await expectInViewport(question); await expect(page.locator("[data-net-classify-sample], [data-net-classify-summary], [data-net-workbench-controls] [data-testid=fold-slider]")).toHaveCount(0); }
async function answerClassification(
  page: Page,
  index: number,
  prediction: boolean,
  truth: boolean,
): Promise<void> {
  const view = page.locator(".fold-view");
  const question = page.locator(
    "aside.workbench-panel [data-net-classify-question]",
  );
  const choices = page.locator("[data-net-classify-predict]");
  await expect(question).toContainText("문제 " + (index + 1) + "/3");
  await expectInViewport(question);
  await expect(choices).toHaveCount(2);
  await expectInViewport(choices);
  await page.locator('[data-net-classify-predict="' + prediction + '"]').tap();
  await expect(view).toHaveAttribute(
    "data-fold-state",
    truth ? "closed" : "unclosed",
    { timeout: 6000 },
  );
  const correct = prediction === truth;
  const feedback = correct
    ? await expectCenteredCorrect(page)
    : page.locator("[data-net-classify-feedback]");
  await expect(feedback).toContainText(
    correct ? "정답입니다" : "다시 생각해 보세요.",
  );
  await expect(feedback).toContainText(truth ? "가 돼요." : "가 되지 않아요.");
}
async function classifyCandidates(page: Page, prefix: string): Promise<void> {
  const view = page.locator(".fold-view");
  const truth = [true, true, false];
  await expect(page.locator('section[aria-label="주제 학습"]')).toHaveAttribute(
    "data-step",
    prefix + "-predict",
  );
  await expectGuidedClassifier(page, prefix);
  for (let index = 0; index < truth.length; index += 1) {
    if (index === 0) {
      await answerClassification(page, index, false, truth[index]);
      const retry = page.locator("[data-net-classify-retry]");
      await expect(retry).toHaveText("다시 고르기");
      await expectInViewport(retry);
      await retry.tap();
      await expect(view).toHaveAttribute("data-fold-state", "flat");
      await expect(page.locator("[data-net-classify-predict]")).toHaveCount(2);
      await expectGuidedClassifier(page, prefix);
    }
    await answerClassification(page, index, truth[index], truth[index]);
    await workshopResult(page).getByRole("button", { name: "확인" }).tap();
    if (index < truth.length - 1) {
      await expect(page.locator("[data-net-classify-question]")).toContainText(
        "문제 " + (index + 2) + "/3",
      );
      await expect(page.locator("[data-net-classify-predict]")).toHaveCount(2);
    }
  }
}

async function matchParts(page: Page, topic: Topic): Promise<void> {
  const panel = page.locator("aside.workbench-panel");
  const board = page.locator(".workshop-topic-visual [data-pick-kind]");
  const { match } = workshopNetCases(topic === "NET-C" ? "cube" : "cuboid");
  const challenges = buildNetMatchChallenges(match, foldNetLayout(match));
  expect(
    challenges.map(({ kind, answerIds }) => [kind, answerIds.length]),
  ).toEqual([
    ["edge", 1],
    ["vertex", 2],
  ]);
  for (const challenge of challenges) {
    await expect(panel.locator("[data-net-match-clue]")).toContainText(
      challenge.kind === "edge" ? "겹치는 선분 한 개" : "겹치는 점 두 개",
    );
    await expect(board).toBeVisible();
    await expect(panel.locator(".net-grid")).toHaveCount(0);
    for (const [index, id] of challenge.answerIds.entries()) {
      await board.locator(`[data-part-id="${id}"]`).tap();
      if (index + 1 < challenge.answerIds.length) {
        await expect(board).toBeVisible();
        await expect(workshopResult(page)).toHaveCount(0);
      }
    }
    const result = await expectCenteredCorrect(page);
    await expect(result).toContainText("겹쳐요.");
    await expect(board).toHaveCount(0);
    await result.getByRole("button", { name: "확인" }).tap();
  }
}

async function drawStroke(
  page: Page,
  cdp: CDPSession,
  from: Point,
  to: Point,
  style: LineStyle,
) {
  await page
    .locator('aside.workbench-panel [data-net-tool="' + style + '"]')
    .tap();
  const points = await page.locator("[data-net-draw-grid]").evaluate(
    (element, values) => {
      const matrix = (element as SVGSVGElement).getScreenCTM();
      if (!matrix) throw new Error("Missing drawing transform");
      return values.map(({ x, y }) => {
        const pixel = new DOMPoint(x, y).matrixTransform(matrix);
        return { x: pixel.x, y: pixel.y };
      });
    },
    [from, to],
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [points[0]],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [points[1]],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

async function drawMissingFace(page: Page, topic: Topic): Promise<void> {
  const kind = topic === "NET-C" ? "cube" : "cuboid";
  const { missingFace } = workshopNetCases(kind).draw;
  const {
    origin: { x, y },
    size: { width, height },
  } = missingFace;
  const corners = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
  const grid = page.locator("[data-net-draw-grid]");
  await expect(grid).toBeVisible();
  await expect(grid).toBeInViewport({ ratio: 0.99 });
  const folds = grid.locator('[data-net-line="fold"]');
  await expect(folds).toHaveCount(4);
  const guides = grid.locator('[data-net-line="attachment"]');
  await expect(guides).toHaveCount(1);
  await expect(guides).not.toHaveCSS("stroke-dasharray", "none");
  await expect(guides).toHaveAttribute("x1", String(x));
  await expect(guides).toHaveAttribute("y1", String(y));
  await expect(guides).toHaveAttribute("y2", String(y + height));
  await expect(
    grid.locator("[data-missing-face], [data-net-draw-point]"),
  ).toHaveCount(0);
  const cdp = await page.context().newCDPSession(page);
  try {
    for (let i = 0; i < 3; i += 1) {
      await drawStroke(page, cdp, corners[i], corners[i + 1], "solid");
      await expect(grid.locator("[data-net-draw-stroke]")).toHaveCount(i + 1);
    }
  } finally {
    await cdp.detach();
  }
  await Promise.all([
    page.waitForSelector('.fold-view[data-fold-state="folding"]', {
      state: "attached",
    }),
    page.locator('[data-net-draw-action="confirm"]').tap(),
  ]);
  await expect(page.locator(".fold-view")).toHaveAttribute(
    "data-fold-state",
    "closed",
  );
}

// prettier-ignore
export async function verifyNetWorkshopFlow(page:Page,topic:Topic,memberId?:string):Promise<void> { await page.setViewportSize({width:1024,height:768}); const prefix=topic.toLowerCase(),activity=page.locator('section[aria-label="주제 학습"][data-topic="'+topic+'"]'),accepted=await activeMemberId(page); if(memberId!==undefined&&memberId!==accepted)throw new Error(NET_MEMBER_ID_INVALID); const exhibits=await readExhibits(page,accepted); await expect(activity).toHaveAttribute("data-step",prefix+"-intro"); await expect(activity.getByText(/점선은 접는 선/)).toBeVisible(); await expect(page.getByTestId("fold-slider")).toHaveCount(0); await activity.getByRole("button",{name:"다음 활동"}).tap(); await expect(activity).toHaveAttribute("data-step",prefix+"-observe"); await observeExamples(page); await classifyCandidates(page,prefix); await matchParts(page,topic); await expect(activity).toHaveAttribute("data-step",prefix+"-build"); await drawMissingFace(page,topic); await expectCenteredCorrect(page); await acknowledge(page); await expect(page.getByRole("heading",{name:"박스 2개 획득"})).toBeVisible(); const saved=await readExhibits(page,accepted),other=topic==="NET-C"?"NET-R":"NET-C"; expect(saved[topic]).toBeTruthy(); expect(saved[other]).toEqual(exhibits[other]); }
