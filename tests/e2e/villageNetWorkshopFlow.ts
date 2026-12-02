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
  watchFoldFeedback,
} from "./netBrowserActions";
import { expectCenteredCorrect, workshopResult } from "./workshopResult";
import * as netDrawing from "../../src/lesson/workshopNetDrawing";
import { workshopNetCases } from "../../src/lesson/workshopNetCases";
import { buildNetMatchChallenges } from "../../src/lesson/workshopNetMatch";
import { foldNetLayout } from "../../src/geometry/netFold";
// prettier-ignore
type Exhibits=Record<string,unknown>;
type ClassroomEntry = {
  className: string;
  token: string;
  name: string;
  avatarId: string;
};
type LineStyle = "solid" | "dashed";
type Point = { x: number; y: number };
type DrawingTask = ReturnType<typeof workshopNetCases>["drawing"][number];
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

// prettier-ignore
async function expectInViewport(locator:Locator):Promise<void> { const count=await locator.count(); expect(count).toBeGreaterThan(0); for(let index=0;index<count;index++)await expect(locator.nth(index)).toBeInViewport({ratio:1}); }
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
  await expect(question).toContainText("문제 " + (index + 1) + "/4");
  await expectInViewport(question);
  await expect(choices).toHaveCount(2);
  await expectInViewport(choices);
  const foldDuration = watchFoldFeedback(page);
  await page.locator('[data-net-classify-predict="' + prediction + '"]').tap();
  await expect(view).toHaveAttribute(
    "data-fold-state",
    truth ? "closed" : "unclosed",
    { timeout: 6000 },
  );
  const correct = prediction === truth;
  const feedback = correct
    ? workshopResult(page)
    : page.locator("[data-net-classify-feedback]");
  await expect(feedback).toHaveCount(0);
  await expect(feedback).toBeVisible({ timeout: 9000 });
  expect(await foldDuration).toBeGreaterThanOrEqual(1800);
  if (correct) await expectCenteredCorrect(page);
  await expect(feedback).toContainText(
    correct ? "정답입니다" : "다시 생각해 보세요.",
  );
  await expect(feedback).toContainText(truth ? "가 돼요." : "가 되지 않아요.");
}

async function classifyCandidates(page: Page, prefix: string): Promise<void> {
  const view = page.locator(".fold-view");
  const truth = [true, true, false, false];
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
  }
}

// prettier-ignore
async function matchParts(page:Page,topic:Topic):Promise<void> { const panel=page.locator("aside.workbench-panel"),board=page.locator(".workshop-topic-visual [data-pick-kind]"),cases=workshopNetCases(topic==="NET-C"?"cube":"cuboid"),challenges=cases.correspond; expect(challenges.map(({kind})=>kind)).toEqual(["edge","edge","vertex","vertex"]); for(const {layout,kind} of challenges){const challenge=buildNetMatchChallenges(layout,foldNetLayout(layout)).find((item)=>item.kind===kind); if(!challenge)throw new Error("NET_MATCH_CHALLENGE_MISSING"); await expect(panel.locator("[data-net-match-clue]")).toContainText(kind==="edge"?"겹치는 선분 한 개":"겹치는 점 두 개"); await expect(board).toBeVisible(); await expect(board.locator(".net-board[data-face-id]")).toHaveCount(layout.faces.length); await expect(panel.locator(".net-grid")).toHaveCount(0); await expect(panel.getByTestId("fold-slider")).toHaveCount(0); await expect(page.locator("[data-board-action], button.face-palette")).toHaveCount(0); for(const [index,id] of challenge.answerIds.entries()){await board.locator(`[data-part-id="${id}"]`).tap(); if(index+1<challenge.answerIds.length){await expect(board).toBeVisible(); await expect(workshopResult(page)).toHaveCount(0);}} const result=await expectCenteredCorrect(page); await expect(result).toContainText("겹쳐요."); await expect(board).toHaveCount(0); await result.getByRole("button",{name:"확인"}).tap();} }

async function drawStroke(
  page: Page,
  cdp: CDPSession,
  from: Point,
  to: Point,
  style: LineStyle,
) {
  const tool = page.locator(`[data-net-tool="${style}"]`);
  for (let attempt = 0; attempt < 3; attempt++)
    if ((await tool.getAttribute("aria-pressed")) !== "true") await tool.tap();
  await expect(tool).toHaveAttribute("aria-pressed", "true");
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

// prettier-ignore
function faceUnits(face:DrawingTask["missingFaces"][number]):[Point,Point][] { const {x,y}=face.origin,{width,height}=face.size,corners=[{x,y},{x:x+width,y},{x:x+width,y:y+height},{x,y:y+height}]; return corners.flatMap((from,side)=>{const to=corners[(side+1)%4],steps=Math.abs(to.x-from.x)+Math.abs(to.y-from.y); return Array.from({length:steps},(_,step)=>[{x:from.x+((to.x-from.x)*step)/steps,y:from.y+((to.y-from.y)*step)/steps},{x:from.x+((to.x-from.x)*(step+1))/steps,y:from.y+((to.y-from.y)*(step+1))/steps}] as [Point,Point]);}); }

// prettier-ignore
const segmentKey=([from,to]:[Point,Point]):string=>`${Math.min(from.x,to.x)},${Math.min(from.y,to.y)}:${Math.max(from.x,to.x)},${Math.max(from.y,to.y)}`,expectedGuideKeys=(drawing:DrawingTask):string[]=>netDrawing.attachmentGuides(drawing.layout,drawing.missingFaces).map((id)=>{const [faceId,,edgeText]=id.split(":"),face=drawing.layout.faces.find((item)=>item.id===faceId),edge=Number(edgeText); if(!face)throw new Error("NET_DRAW_GUIDE_FACE_MISSING"); const {x,y}=face.origin,{width,height}=face.size,corners:Point[]=[{x,y},{x:x+width,y},{x:x+width,y:y+height},{x,y:y+height}],from=corners[edge],to=corners[(edge+1)%4]; if(!from||!to)throw new Error("NET_DRAW_GUIDE_EDGE_MISSING"); return segmentKey([from,to]);}).sort();

async function drawMissingFaces(
  page: Page,
  drawing: DrawingTask,
): Promise<void> {
  const grid = page.locator("[data-net-draw-grid]");
  expect(netDrawing.drawingBounds()).toMatchObject({
    left: 0,
    top: 0,
    right: 5,
    bottom: 6,
    width: 5,
    height: 6,
  });
  await expect(grid).toBeVisible();
  await expect(grid).toBeInViewport({ ratio: 0.99 });
  const guides = grid.locator('[data-net-line="attachment"]');
  const expectedGuides = expectedGuideKeys(drawing);
  // prettier-ignore
  const renderedGuides=await guides.evaluateAll((lines)=>lines.map((line)=>[Number(line.getAttribute("x1")),Number(line.getAttribute("y1")),Number(line.getAttribute("x2")),Number(line.getAttribute("y2"))]));
  // prettier-ignore
  expect(renderedGuides.map(([x1,y1,x2,y2])=>segmentKey([{x:x1,y:y1},{x:x2,y:y2}])).sort()).toEqual(expectedGuides);
  for (const guide of await guides.all())
    await expect(guide).not.toHaveCSS("stroke-dasharray", "none");
  await expect(
    grid.locator("[data-missing-face], [data-net-draw-point]"),
  ).toHaveCount(0);
  const segments = drawing.missingFaces.flatMap(faceUnits),
    counts = new Map<string, number>();
  for (const segment of segments)
    counts.set(segmentKey(segment), (counts.get(segmentKey(segment)) ?? 0) + 1);
  const fixed = new Set(
    drawing.layout.faces.flatMap(faceUnits).map(segmentKey),
  );
  const strokes = new Map<
    string,
    { from: Point; to: Point; style: LineStyle }
  >();
  for (const [from, to] of segments) {
    const key = segmentKey([from, to]);
    if (fixed.has(key) && counts.get(key) === 1) continue;
    strokes.set(key, {
      from,
      to,
      style: counts.get(key)! > 1 ? "dashed" : "solid",
    });
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    let index = 0;
    for (const stroke of strokes.values()) {
      await drawStroke(page, cdp, stroke.from, stroke.to, stroke.style);
      await expect(grid.locator("[data-net-draw-stroke]")).toHaveCount(++index);
      // prettier-ignore
      await expect(grid.locator("[data-net-draw-stroke]").last()).toHaveAttribute("data-net-draw-stroke", stroke.style);
    }
  } finally {
    await cdp.detach();
  }
  const confirm = page.locator('[data-net-draw-action="confirm"]');
  await Promise.all([
    // prettier-ignore
    page.locator(".fold-view[data-fold-state=folding]").waitFor({ state: "attached" }),
    expect(async () => {
      if (await confirm.isVisible()) await confirm.tap();
      await expect(confirm).toBeHidden({ timeout: 1000 });
    }).toPass({ timeout: 7000 }),
  ]);
  // prettier-ignore
  await expect(page.locator(".fold-view[data-fold-state=closed]")).toHaveCount(1);
}
// prettier-ignore
export async function verifyNetWorkshopFlow(page:Page,topic:Topic,memberId?:string):Promise<void> { await page.setViewportSize({width:1024,height:768}); const prefix=topic.toLowerCase(),activity=page.locator('section[aria-label="주제 학습"][data-topic="'+topic+'"]'),accepted=await activeMemberId(page); if(memberId!==undefined&&memberId!==accepted)throw new Error(NET_MEMBER_ID_INVALID); const exhibits=await readExhibits(page,accepted); await expect(activity).toHaveAttribute("data-step",prefix+"-intro"); await expect(page.locator(".fold-view")).toHaveAttribute("data-fold-state","flat"); await expect(activity.getByText(/점선은 접는 선/)).toBeVisible(); await expect(page.getByTestId("fold-slider")).toHaveCount(0); await activity.getByRole("button",{name:"다음 활동"}).tap(); await expect(activity).toHaveAttribute("data-step",prefix+"-observe"); await observeExamples(page); await classifyCandidates(page,prefix); await matchParts(page,topic); await expect(activity).toHaveAttribute("data-step",prefix+"-build"); const drawings=workshopNetCases(topic==="NET-C"?"cube":"cuboid").drawing; expect(drawings).toHaveLength(2); expect(new Set(drawings.map(({layout,missingFaces})=>JSON.stringify({layout,missingFaces}))).size).toBe(2); const drawnFolds:string[]=[]; for(let index=0;index<drawings.length;index++){const drawing=drawings[index]; await drawMissingFaces(page,drawing); const completed={...drawing.layout,faces:[...drawing.layout.faces,...drawing.missingFaces]},expected=foldNetLayout(completed); expect(expected.ok).toBe(true); const rendered=await page.locator('.fold-view [data-testid^="fold-face-"]').evaluateAll((nodes)=>nodes.map((node)=>`${node.getAttribute("data-testid")}=${node.getAttribute("data-correspondence-id")}`).sort()); expect(rendered).toEqual(expected.correspondence.faces.map(({faceId,foldedFaceId})=>`fold-face-${faceId}=${foldedFaceId}`).sort()); const folded=await foldSignature(page); expect(folded).not.toBe(""); drawnFolds.push(folded); if(index===0){await expect(workshopResult(page)).toHaveCount(0); await expect(page.getByRole("heading",{name:"박스 2개 획득"})).toHaveCount(0); const next=page.getByRole("dialog",{name:"문제 결과"}).filter({hasText:"다음 전개도도 그려 보세요."}); await expect(next).toBeVisible(); await next.getByRole("button",{name:"확인"}).tap(); await expect(page.locator("[data-net-draw-grid]")).toBeVisible();}} expect(new Set(drawnFolds).size).toBe(drawings.length); await expectCenteredCorrect(page); await acknowledge(page); await expect(page.getByRole("heading",{name:"박스 2개 획득"})).toBeVisible(); const saved=await readExhibits(page,accepted),other=topic==="NET-C"?"NET-R":"NET-C",last=drawings[1]; expect(saved[topic]).toEqual({...last.layout,faces:[...last.layout.faces,...last.missingFaces]}); expect(saved[other]).toEqual(exhibits[other]); }
