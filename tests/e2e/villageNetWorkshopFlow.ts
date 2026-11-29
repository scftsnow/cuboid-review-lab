import { expect, type Locator, type Page } from "@playwright/test";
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
type Exhibits = Record<string, unknown>;
type ClassroomEntry = {
  className: string;
  token: string;
  name: string;
  avatarId: string;
};
type LineStyle = "solid" | "dashed";
type Rect = { x: number; y: number; w: number; h: number };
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
// prettier-ignore
async function waitFoldProgress(page: Page, minimum: number, maximum: number): Promise<void> { const view=page.locator(".fold-view"); for(let attempt=0;attempt<120;attempt+=1){const progress=Number((await view.getAttribute("data-fold-progress"))??"0"); if(progress>=minimum&&progress<=maximum)return; await page.waitForTimeout(25);} throw new Error("NET_FOLD_MOTION_TIMEOUT"); }
// prettier-ignore
async function checkFoldMotion(page: Page): Promise<void> { const view=page.locator(".fold-view"); await slideTo(page,false); const flat=await foldSignature(page),started=Date.now(); await page.locator('[data-net-view="fold"]').tap(); await waitFoldProgress(page,0.3,0.7); await expect(view).toHaveAttribute("data-fold-state","folding"); const middle=await foldSignature(page); await expect(view).toHaveAttribute("data-fold-state","closed",{timeout:2500}); const foldMs=Date.now()-started; expect(foldMs).toBeGreaterThan(500); expect(foldMs).toBeLessThan(1900); const closed=await foldSignature(page); expect(middle).not.toBe(flat); expect(middle).not.toBe(closed); const reverseStarted=Date.now(); await page.locator("[data-net-unfold]").tap(); await waitFoldProgress(page,0.3,0.7); const reopened=await foldSignature(page); await expect(view).toHaveAttribute("data-fold-state","flat",{timeout:2500}); const unfoldMs=Date.now()-reverseStarted; expect(unfoldMs).toBeGreaterThan(500); expect(unfoldMs).toBeLessThan(1900); expect(reopened).not.toBe(closed); expect(await foldSignature(page)).toBe(flat); await page.locator('[data-net-view="fold"]').tap(); await page.waitForTimeout(120); await slideTo(page,false); await expect(view).toHaveAttribute("data-fold-progress","0"); await page.waitForTimeout(180); expect(Number(await view.getAttribute("data-fold-progress"))).toBe(0); await expect(page.locator("[data-net-workbench-controls]")).not.toContainText(/\d+%/); }
// prettier-ignore
async function observeExamples(page: Page): Promise<void> { const view=page.locator(".fold-view"),more=page.locator("[data-net-observe-continue]"),signatures=new Set<string>(); await expect(more).toBeDisabled(); for(let index=0;index<3;index+=1){const sample=page.locator('[data-net-observe-sample="'+index+'"]'); await sample.tap(); await expect(sample).toHaveAttribute("aria-pressed","true"); if(index===0)await checkFoldMotion(page); await slideTo(page,false); if(index===1)await slideTo(page,true); else await page.locator("[data-net-fold-end]").tap(); await expect(view).toHaveAttribute("data-fold-state","closed"); signatures.add(await foldSignature(page)); if(index===1)await expect(more).toBeDisabled();} expect(signatures.size).toBe(3); await expect(more).toBeEnabled(); await more.tap(); }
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
  const question = page.locator("[data-net-classify-question]");
  const choices = page.locator("[data-net-classify-predict]");
  await expect(question).toContainText("문제 " + (index + 1) + "/4");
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
  const truth = [true, true, false, false];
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
        "문제 " + (index + 2) + "/4",
      );
      await expect(page.locator("[data-net-classify-predict]")).toHaveCount(2);
    }
  }
}
// prettier-ignore
async function matchParts(page: Page): Promise<void> { const feedback=page.locator("[data-net-match-feedback]"); for(let index=0;index<MATCH_LABELS.length;index+=1){await expect(page.locator("[data-net-match-clue]")).toContainText(MATCH_LABELS[index]); const tag=await page.locator(".fold-view [data-correspondence-id].is-highlighted").first().evaluate((node)=>node.tagName.toLowerCase()); const selector=tag==="line"?"rect.net-edge-hit[data-part-id]":tag==="circle"?"circle.net-vertex-hit[data-part-id]":"g.net-board[data-part-id]"; const candidates=await page.locator(selector).evaluateAll((nodes)=>nodes.map((node)=>node.getAttribute("data-part-id")).filter((id):id is string=>Boolean(id))); let matched=false; for(const candidate of candidates){await page.locator(selector+'[data-part-id="'+candidate+'"]').dispatchEvent("click"); const text=(await feedback.textContent())??""; if(text.includes("접어서 확인해 보세요.")){matched=true;break;}} expect(matched).toBe(true); await expect(page.locator("[data-net-match-fold]")).toBeEnabled(); await page.locator("[data-net-match-fold]").tap(); await expect(feedback).toContainText("접어서 확인했습니다."); const next=page.locator("[data-net-match-next]"); if(await next.count())await next.tap(); else await page.locator("[data-net-match-continue]").tap();} }
// prettier-ignore
function corners(rect:Rect):readonly[number,number][] { const {x,y,w,h}=rect; return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]]; }
// prettier-ignore
function same(a:readonly number[],b:readonly number[]):boolean { return Math.abs(a[0]-b[0])<1e-6&&Math.abs(a[1]-b[1])<1e-6; }
// prettier-ignore
function expectedStyles(missing:Rect,faces:readonly Rect[]):LineStyle[] { const points=corners(missing); return [0,1,2,3].map((edge)=>{const start=points[edge],end=points[(edge+1)%4]; const shared=faces.some((face)=>{const other=corners(face); return [0,1,2,3].some((turn)=>{const from=other[turn],to=other[(turn+1)%4]; return (same(start,from)&&same(end,to))||(same(start,to)&&same(end,from));});}); return shared?"dashed":"solid";}); }
// prettier-ignore
async function drawStroke(page:Page,from:number,to:number,style:LineStyle):Promise<void> { await page.locator('[data-net-tool="'+style+'"]').tap(); const startBox=await page.locator('g[data-net-draw-point="'+from+'"]').boundingBox(),endBox=await page.locator('g[data-net-draw-point="'+to+'"]').boundingBox(); if(!startBox||!endBox)throw new Error("NET_DRAW_POINT_MISSING"); const start={x:startBox.x+startBox.width/2,y:startBox.y+startBox.height/2},end={x:endBox.x+endBox.width/2,y:endBox.y+endBox.height/2}; const grid=page.locator("svg[data-net-draw-grid]"),pointer={pointerId:1,isPrimary:true,bubbles:true}; await page.locator('g[data-net-draw-point="'+from+'"]').dispatchEvent("pointerdown",{...pointer,clientX:start.x,clientY:start.y}); await grid.dispatchEvent("pointermove",{...pointer,clientX:end.x,clientY:end.y}); await grid.dispatchEvent("pointerup",{...pointer,clientX:end.x,clientY:end.y}); }
// prettier-ignore
async function drawMissingFace(page:Page):Promise<void> { const missing=await page.locator("rect[data-missing-face]").evaluate((node)=>({x:Number(node.getAttribute("x")),y:Number(node.getAttribute("y")),w:Number(node.getAttribute("width")),h:Number(node.getAttribute("height"))})),faces=await page.locator("rect.net-face-shape[data-face-id]").evaluateAll((nodes)=>nodes.map((node)=>({x:Number(node.getAttribute("x")),y:Number(node.getAttribute("y")),w:Number(node.getAttribute("width")),h:Number(node.getAttribute("height"))}))); const styles=expectedStyles(missing,faces),confirm=page.locator('[data-net-draw-action="confirm"]'),wrong:LineStyle=styles[0]==="solid"?"dashed":"solid"; await drawStroke(page,0,1,wrong); await confirm.tap(); await expect(page.locator("[data-net-draw-message]")).toContainText("선 종류와 위치를 다시 확인하세요."); expect(await page.getByTestId("topic-complete").count()).toBe(0); await page.locator('[data-net-draw-action="clear"]').tap(); for(let edge=0;edge<4;edge+=1)await drawStroke(page,edge,(edge+1)%4,styles[edge]); const drawn=await page.locator("line[data-net-draw-stroke]").evaluateAll((nodes)=>nodes.map((node)=>({stroke:node.getAttribute("stroke"),dashed:Boolean(node.getAttribute("stroke-dasharray"))}))); expect(drawn).toHaveLength(4); drawn.forEach((stroke,index)=>{expect(stroke.stroke).toBe(styles[index]==="dashed"?"#b45309":"#1d4ed8");expect(stroke.dashed).toBe(styles[index]==="dashed");}); await confirm.tap(); await expect(page.locator("[data-net-build-status]")).toContainText("완성한 전개도를 저장했습니다."); }
// prettier-ignore
export async function verifyNetWorkshopFlow(page:Page,topic:Topic,memberId?:string):Promise<void> { await page.setViewportSize({width:1024,height:768}); const prefix=topic.toLowerCase(),activity=page.locator('section[aria-label="주제 학습"][data-topic="'+topic+'"]'),accepted=await activeMemberId(page); if(memberId!==undefined&&memberId!==accepted)throw new Error(NET_MEMBER_ID_INVALID); const exhibits=await readExhibits(page,accepted); await expect(activity).toHaveAttribute("data-step",prefix+"-observe"); await observeExamples(page); await classifyCandidates(page,prefix); await matchParts(page); await expect(activity).toHaveAttribute("data-step",prefix+"-build"); await drawMissingFace(page); await expectCenteredCorrect(page); await acknowledge(page); await expect(page.getByRole("heading",{name:"박스 2개 획득"})).toBeVisible(); const saved=await readExhibits(page,accepted),other=topic==="NET-C"?"NET-R":"NET-C"; expect(saved[topic]).toBeTruthy(); expect(saved[other]).toEqual(exhibits[other]); }
