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
import { expectCenteredCorrect } from "./workshopResult";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import { rectOf } from "../../src/geometry/netLayoutGeometry";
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
const MATCH_LABELS = ["모서리", "꼭짓점", "면"] as const;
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
    signatures.add(await foldSignature(page));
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
async function expectGuidedClassifier(page: Page): Promise<void> { const question=page.locator("[data-net-classify-question]"); await expect(question).toBeVisible(); await expect(question).toContainText("이 전개도는 접힐까요?"); await expectInViewport(question); await expect(page.locator("[data-net-classify-sample]")).toHaveCount(0); await expect(page.locator("[data-net-classify-summary]")).toHaveCount(0); await expect(page.locator("[data-net-workbench-controls] [data-net-view], [data-net-workbench-controls] [data-net-fold-end], [data-net-workbench-controls] [data-net-unfold], [data-net-workbench-controls] [data-testid=fold-slider]")).toHaveCount(0); }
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
  const feedback = page.locator("[data-net-classify-feedback]");
  await expect(feedback).toContainText(
    prediction === truth ? "맞았어요." : "다시 생각해 보세요.",
  );
  await expect(feedback).toContainText(
    truth ? "이 전개도는 접혀요." : "이 전개도는 접히지 않아요.",
  );
}
async function classifyCandidates(page: Page, prefix: string): Promise<void> {
  const view = page.locator(".fold-view");
  const truth = [true, true, false];
  await expect(page.locator('section[aria-label="주제 학습"]')).toHaveAttribute(
    "data-step",
    prefix + "-predict",
  );
  await expectGuidedClassifier(page);
  for (let index = 0; index < truth.length; index += 1) {
    if (index === 0) {
      await answerClassification(page, index, false, truth[index]);
      const retry = page.locator("[data-net-classify-retry]");
      await expect(retry).toHaveText("다시 고르기");
      await expectInViewport(retry);
      await retry.tap();
      await expect(view).toHaveAttribute("data-fold-state", "flat");
      await expect(page.locator("[data-net-classify-predict]")).toHaveCount(2);
      await expectGuidedClassifier(page);
    }
    await answerClassification(page, index, truth[index], truth[index]);
    const action =
      index === truth.length - 1
        ? page.locator("[data-net-classify-submit]")
        : page.locator("[data-net-classify-next]");
    await expect(action).toHaveCount(1);
    await expectInViewport(action);
    if (index === truth.length - 1) {
      await expect(action).toHaveText("다음 활동");
      await action.tap();
      await expectCenteredCorrect(page);
      await acknowledge(page);
    } else {
      await expect(action).toHaveText("다음 문제");
      await action.tap();
      await expect(page.locator("[data-net-classify-question]")).toContainText(
        "문제 " + (index + 2) + "/3",
      );
      await expect(page.locator("[data-net-classify-predict]")).toHaveCount(2);
    }
  }
}

async function matchParts(page: Page): Promise<void> {
  const panel = page.locator("aside.workbench-panel");
  const board = page.locator(".workshop-topic-visual [data-pick-kind]");
  const feedback = panel.locator("[data-net-match-feedback]");
  const targets = ["rect.net-edge-hit", "circle.net-vertex-hit", "g.net-board"];
  for (let index = 0; index < MATCH_LABELS.length; index += 1) {
    await expect(panel.locator("[data-net-match-clue]")).toContainText(
      MATCH_LABELS[index],
    );
    await expect(board).toBeVisible();
    await expect(panel.locator(".net-grid")).toHaveCount(0);
    const candidates = await board.locator(targets[index]).all();
    for (const candidate of candidates) {
      await candidate.dispatchEvent("click");
      if ((await feedback.textContent())?.includes("접어서 확인해 보세요."))
        break;
    }
    const fold = panel.locator("[data-net-match-fold]");
    await expect(fold).toBeEnabled();
    await fold.tap();
    await expect(feedback).toContainText("접어서 확인했습니다.");
    await expect(board).toHaveCount(0);
    const next = panel.locator(
      "[data-net-match-next], [data-net-match-continue]",
    );
    await next.tap();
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
  const { layout, missingFace } = workshopNetCases(kind).draw;
  const right = Math.max(...layout.faces.map((face) => rectOf(face)!.right));
  const top = kind === "cube" ? 1 : 3;
  const { width, height } = missingFace.size;
  const corners = [
    { x: right, y: top },
    { x: right + width, y: top },
    { x: right + width, y: top + height },
    { x: right, y: top + height },
  ];
  const panel = page.locator("aside.workbench-panel");
  const grid = page.locator("[data-net-draw-grid]");
  await expect(grid).toBeVisible();
  await expect(grid).toBeInViewport({ ratio: 0.99 });
  await expect(
    grid.locator("[data-missing-face], [data-net-draw-point]"),
  ).toHaveCount(0);
  const cdp = await page.context().newCDPSession(page);
  try {
    for (let i = 0; i < 4; i += 1) {
      await drawStroke(
        page,
        cdp,
        corners[i],
        corners[(i + 1) % 4],
        i === 3 ? "dashed" : "solid",
      );
      await expect(grid.locator("[data-net-draw-stroke]")).toHaveCount(i + 1);
    }
  } finally {
    await cdp.detach();
  }
  await panel.locator('[data-net-draw-action="confirm"]').tap();
  await expect(panel.locator("[data-net-build-status]")).toContainText(
    "완성한 전개도를 저장했습니다.",
  );
}

// prettier-ignore
export async function verifyNetWorkshopFlow(page:Page,topic:Topic,memberId?:string):Promise<void> { await page.setViewportSize({width:1024,height:768}); const prefix=topic.toLowerCase(),activity=page.locator('section[aria-label="주제 학습"][data-topic="'+topic+'"]'),accepted=await activeMemberId(page); if(memberId!==undefined&&memberId!==accepted)throw new Error(NET_MEMBER_ID_INVALID); const exhibits=await readExhibits(page,accepted); await expect(activity).toHaveAttribute("data-step",prefix+"-observe"); await observeExamples(page); await classifyCandidates(page,prefix); await matchParts(page); await expect(activity).toHaveAttribute("data-step",prefix+"-build"); await drawMissingFace(page,topic); await expectCenteredCorrect(page); await acknowledge(page); await expect(page.getByRole("heading",{name:"박스 2개 획득"})).toBeVisible(); const saved=await readExhibits(page,accepted),other=topic==="NET-C"?"NET-R":"NET-C"; expect(saved[topic]).toBeTruthy(); expect(saved[other]).toEqual(exhibits[other]); }
