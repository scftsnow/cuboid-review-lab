import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { PerspectiveCamera, Vector3 } from "three";
import { FOUNTAIN_PART_SCALE } from "../../src/village/fountainPartMesh";
import { readWorkshopRewardLedger } from "../../src/progress/workshopRewardInventory";
import {
  ALL_REWARD_IDS,
  findRewardPartSeed,
  WORKSHOP_REWARD_RULES,
} from "../../src/progress/workshopRewardRules";
import {
  isValidProgressMemberId,
  progressStorageKey,
} from "../../src/progress/progressStorageKey";
import {
  activeMemberId,
  verifyNetWorkshopFlow,
} from "./villageNetWorkshopFlow";
import {
  createVillageTouchStudent,
  finishStudentWelcome,
  type VillageTouchStudent,
  type WorkshopTopic,
} from "./villageTouchStudent";
import { verifyWorkshopPartTouches } from "./workshopPartTouch";

test.use({
  reducedMotion: "reduce",
  viewport: { width: 820, height: 1180 },
  deviceScaleFactor: 1,
  trace: "off",
  video: "off",
  screenshot: "off",
  launchOptions: {
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
});
test.skip(({ browserName }) => browserName !== "chromium", "CDP only");
test.setTimeout(900_000);
type Pose = { x: number; z: number; yaw: number };
type WorkBody = { title?: unknown; placements?: unknown; parts?: unknown };
type SavedEntry = {
  className: string;
  token: string;
  name: string;
  avatarId: string;
};
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
const region = (page: Page, topic: WorkshopTopic) =>
  page.locator(
    topic === "SOLID"
      ? "aside.workbench-panel"
      : `section[aria-label="주제 학습"][data-topic="${topic}"]`,
  );
// prettier-ignore
async function ledger(page: Page, member: string) {
 const entries=await page.evaluate(()=>Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>{const k=localStorage.key(i)!;return [k,localStorage.getItem(k)??""];})));
 const storage={getItem:(k:string)=>entries[k]??null,setItem:(k:string,v:string)=>{entries[k]=v;},removeItem:(k:string)=>{delete entries[k];},clear:()=>{for(const k of Object.keys(entries))delete entries[k];},key:(i:number)=>Object.keys(entries)[i]??null,get length(){return Object.keys(entries).length;}} as Storage;
 const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
 try{return readWorkshopRewardLedger(member);}finally{if(previous)Object.defineProperty(globalThis,"localStorage",previous);else Reflect.deleteProperty(globalThis,"localStorage");}
}
// prettier-ignore
async function expectRewards(page: Page, member: string) {
 const result=await ledger(page,member);
 expect(result.count).toBe(ALL_REWARD_IDS.length);
 expect([...new Set(result.rewardIds)].sort()).toEqual([...ALL_REWARD_IDS].sort());
 for(const rule of WORKSHOP_REWARD_RULES){const ids=rule.parts.map((part)=>part.id);expect(result.rewardIds.filter((id)=>ids.includes(id))).toHaveLength(ids.length);}
 for(const part of result.parts){const seed=findRewardPartSeed(part.id)!;expect(part.dimensions).toEqual(seed.dimensions);}
}
// prettier-ignore
async function expectProgress(page: Page, member: string) {
 const raw=await page.evaluate((key)=>localStorage.getItem(key)??"",progressStorageKey(member));
 const saved=JSON.parse(raw) as {topicStates?:Record<string,{quizzes?:Record<string,{lastResult?:{correct?:boolean},everAcknowledged?:boolean}>}>};
 for(const rule of WORKSHOP_REWARD_RULES)for(const id of rule.requiredQuizIds){const quiz=saved.topicStates?.[rule.topicId]?.quizzes?.[id];expect(quiz?.lastResult?.correct).toBe(true);expect(quiz?.everAcknowledged).toBe(true);}
}
// prettier-ignore
async function explanation(page: Page, act: () => Promise<void>, text: string, marker?: string) {
 const box=page.locator(".feedback-explanation");
 const checks=[expect(box).toHaveText(text),expect(box).toHaveCSS("text-align","center")];
 if(marker)checks.push(expect(page.getByText(marker,{exact:true})).toBeVisible());
 await act();await Promise.all(checks);
}
// prettier-ignore
async function solidFlow(page: Page) {
 await expect(heading(page,"두 도형 살펴보기")).toBeVisible();await button(page,"다음 활동").tap();
 const choices=region(page,"SOLID").getByRole("group",{name:"정답 고르기"});
 await choices.getByRole("button",{name:"그 외"}).tap();await expect(page.getByText("도형을 다시 살펴보고 골라 보세요.")).toBeVisible();
 await explanation(page,()=>choices.getByRole("button",{name:"직육면체"}).tap(),"직사각형 여섯 면이에요.","✓ 정답입니다!");await button(page,"다음 도형").tap();
 const cube=choices.getByRole("button",{name:"정육면체"});const cuboid=choices.getByRole("button",{name:"직육면체"});
 await cube.tap();await expect(cube).toHaveAttribute("aria-pressed","true");await expect(page.getByText("알맞은 이름을 하나 더 골라요.",{exact:true})).toBeVisible();
 await cube.tap();await expect(page.getByText("알맞은 이름을 하나 더 골라요.",{exact:true})).toBeVisible();
 await choices.getByRole("button",{name:"그 외"}).tap();await expect(page.getByText("도형을 다시 살펴보고 골라 보세요.")).toBeVisible();
 await explanation(page,()=>cuboid.tap(),"모든 면이 같은 정사각형이라 정육면체이자 직육면체예요.");await expect(cube).toHaveAttribute("aria-pressed","true");await expect(cuboid).toHaveAttribute("aria-pressed","true");
 await button(page,"다음 도형").tap();
 for(const [problem,text] of [[3,"직사각형 여섯 면이 아니에요."],[4,"삼각형 면이 있는 기둥이에요."]] as const){await expect(page.getByText(`문제 ${problem} / 4`,{exact:true})).toBeVisible();await explanation(page,()=>choices.getByRole("button",{name:"그 외"}).tap(),text);await button(page,problem===4?"다음 활동":"다음 도형").tap();}
 await expect(heading(page,"구성 요소 알아보기")).toBeVisible();await verifyWorkshopPartTouches(page);await expect(heading(page,"구성 요소 찾아 세기")).toBeVisible();
 await page.setViewportSize({width:970,height:593});const fields=page.getByRole("form",{name:"구성 요소 개수 입력"});
 for(const [kind,value] of [["면","5"],["모서리","12"],["꼭짓점","8"]] as const)await fields.getByRole("textbox",{name:kind,exact:true}).fill(value);
 await button(page,"세기 제출").tap();await expect(page.getByText("다시 생각해 보세요",{exact:true})).toBeVisible();await expect(button(page,"확인")).toHaveCount(0);
 await button(page,"다시 하기").tap();await fields.getByRole("textbox",{name:"면",exact:true}).fill("6");
 await explanation(page,()=>button(page,"세기 제출").tap(),"직육면체는 면 6개, 모서리 12개, 꼭짓점 8개가 있어요.","정답입니다");
 await button(page,"확인").tap();await expect(heading(page,"도형 부품 만들기")).toBeVisible();await page.setViewportSize({width:820,height:1180});
}
// prettier-ignore
async function sketchFlow(page: Page, member: string) {
 const activity=region(page,"SKETCH");const canvas=page.locator("canvas.village-canvas");const status=activity.getByRole("status",{name:"결과 확인"});
 const submit=()=>activity.getByTestId("sketch-submit").tap();const next=()=>button(page,"다음 활동").tap();
 const feedback=(name:string)=>status.getByRole("button",{name});const edge=(a:string,b:string)=>activity.locator(`[data-testid="sketch-edge"][data-edge-key="${[a,b].sort().join("|")}"]`);
 const draw=async(pair:string)=>{const [from,to]=pair.split("-");for(const id of [from,to])await activity.locator(`[data-testid="sketch-point"][data-point-id="${id}"]`).dispatchEvent("click");await expect(edge(from,to)).toHaveCount(1);};
 const style=(value:string)=>activity.locator(`[data-testid="sketch-line-style"][data-style="${value}"]`).tap();
 const before=await canvas.screenshot();const box=(await canvas.boundingBox())!;
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+120,box.y+30,{steps:8});await page.mouse.up();
 await expect.poll(async()=>!(await canvas.screenshot()).equals(before)).toBe(true);await next();await activity.locator("[data-testid=\"sketch-reveal\"]").tap();await next();
 await expect(activity).toHaveAttribute("data-step","sketch-fix");await edge("p2","p3").dispatchEvent("click");await style("solid");await next();
 await submit();await expect(status).toContainText("모서리 2개가 빠졌어요");expect((await ledger(page,member)).count).toBe(1);
 await feedback("다시 하기").tap();await style("solid");await draw("p4-p1");await style("dashed");await draw("p4-p8");await submit();await expect(status).toContainText("정답입니다");await feedback("확인").tap();
 await style("solid");for(const pair of "p1-p2 p2-p3 p3-p4 p4-p1 p1-p5 p2-p6 p3-p7 p5-p6 p6-p7".split(" "))await draw(pair);
 await style("dashed");for(const pair of "p7-p8 p8-p5 p4-p8".split(" "))await draw(pair);
 await expect(activity.locator("[data-testid=\"sketch-edge\"]")).toHaveCount(12);await submit();await expect(status).toContainText("정답입니다");await feedback("확인").tap();
 await expect(activity.getByTestId("topic-complete")).toBeVisible();
}
// prettier-ignore
async function facesFlow(page: Page, member: string) {
 const activity=region(page,"FACES");const faces=["fBack","fFront","fBottom","fTop","fLeft","fRight"];const opposite=(face:string)=>faces[faces.indexOf(face)^1];
 const status=activity.getByRole("status",{name:"결과 확인"});
 const answer=async(base:string,first:string,second:string)=>{const baseButton=activity.getByTestId("base-face-"+base);if(base==="fTop"){await baseButton.tap();await activity.getByTestId("faces-submit").tap();await expect(status).toContainText("다시 생각해 보세요");expect((await ledger(page,member)).count).toBe(2);await status.getByRole("button",{name:"다시 하기"}).tap();}await baseButton.tap();
  await activity.getByTestId(first+"-face-option-"+opposite(base)).tap();for(const face of faces.filter((id)=>id!==base&&id!==opposite(base)))await activity.getByTestId(second+"-face-option-"+face).tap();
  await activity.getByTestId("faces-submit").tap();await expect(status).toContainText("정답입니다");await status.getByRole("button",{name:"확인"}).tap();};
 for(const [step,base,first,second] of [["faces-find","fTop","opposite","side"],["faces-select","fLeft","parallel","perpendicular"]] as const){let attempt=0;while(attempt++<8&&(await activity.getAttribute("data-step"))!==step)await button(page,"다음 활동").tap();await expect(activity).toHaveAttribute("data-step",step);await answer(base,first,second);}
 await expect(activity.getByTestId("topic-complete")).toBeVisible();
}
// prettier-ignore
async function openWorkshop(student: VillageTouchStudent, topic: WorkshopTopic) {
 await expect(async()=>student.openWorkshop(topic)).toPass({timeout:150_000,intervals:[1000,2000,5000]});
}
// prettier-ignore
async function dragJoystick(page: Page, cdp: CDPSession, dx: number, dy: number, wait: number) {
 const stick=page.getByRole("group",{name:"이동 조이스틱"});const box=(await stick.boundingBox())!;const center={x:box.x+box.width/2,y:box.y+box.height/2};
 await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[center]});
 try{await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:center.x+dx,y:center.y+dy}]});await page.waitForTimeout(wait);}finally{await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
 await page.waitForTimeout(260);
}
// prettier-ignore
async function goTo(page: Page, cdp: CDPSession, poseRef: {current:Pose|null}, x: number, z: number, near = 0.9) {
 for(let i=0;i<42;i+=1){const here=poseRef.current;if(!here){await page.waitForTimeout(260);continue;}const [dx,dz]=[x-here.x,z-here.z];if(Math.hypot(dx,dz)<near)return;
  const heading=Math.atan2(dx,dz);const error=Math.atan2(Math.sin(heading-here.yaw),Math.cos(heading-here.yaw));
  if(Math.abs(error)>0.15){const strength=Math.abs(error)<0.35?16:37;const wait=Math.min(630,Math.max(100,(Math.abs(error)/2.7)*1000+65));await dragJoystick(page,cdp,error>0?-strength:strength,0,wait);}
  else{const wait=Math.min(1050,Math.max(210,((Math.hypot(dx,dz)-0.18)/4)*1000+45));await dragJoystick(page,cdp,0,-42,wait);}}
 throw new Error("FOUNTAIN_WALK_FAILED");
}
// prettier-ignore
async function walkFountain(page: Page, cdp: CDPSession, poseRef: {current:Pose|null}, action: string) {
 const here=poseRef.current;if(!here)throw new Error("FOUNTAIN_POSE_MISSING");
 await goTo(page,cdp,poseRef,0,here.z,1.4);await goTo(page,cdp,poseRef,0,2.1,1.4);for(let i=0;i<6&&!(await button(page,action).isVisible());i+=1){try{await goTo(page,cdp,poseRef,1.5,0.3,0.7);}catch{await page.waitForTimeout(260);}}
 await expect(button(page,action)).toBeVisible({timeout:30000});
}
// prettier-ignore
async function floorPoint(page: Page, cellX: number, cellZ: number) {
 const box=(await page.locator("[data-testid=\"fountain-canvas\"][data-mode=\"assembly\"]").boundingBox())!;const scale=FOUNTAIN_PART_SCALE;const center=new Vector3(4*scale,1.2*scale,4*scale);
 const camera=new PerspectiveCamera(46,box.width/box.height,0.01,100);const azimuth=0.68,elevation=0.68,distance=3.8;
 camera.position.set(center.x+distance*Math.sin(azimuth)*Math.cos(elevation),center.y+distance*Math.sin(elevation),center.z+distance*Math.cos(azimuth)*Math.cos(elevation));
 camera.lookAt(center);camera.updateMatrixWorld(true);camera.updateProjectionMatrix();
 const projected=new Vector3(cellX*scale,0,cellZ*scale).project(camera);return {x:box.x+((projected.x+1)/2)*box.width,y:box.y+((1-projected.y)/2)*box.height};
}
// prettier-ignore
async function placePart(page: Page, partId: string, cellX: number, cellZ: number, turns = 0) {
 await page.locator(`[data-testid="fountain-part"][data-part-id="${partId}"]`).tap();
 for(let i=0;i<turns;i+=1)await page.getByTestId("fountain-rotate").tap();
 const point=await floorPoint(page,cellX,cellZ);await page.touchscreen.tap(point.x,point.y);
 await expect(page.getByTestId("fountain-assembly")).toHaveAttribute("data-preview-state","valid");
 await page.getByTestId("fountain-confirm").tap();
}
// prettier-ignore
async function joinStudent(page: Page, className: string, name: string) {
 const response=await page.request.post("/api/classroom/join",{data:{className,name,avatarId:"robot"}});expect(response.ok()).toBe(true);
 const session=(await response.json()) as {id?:unknown,token?:unknown};if(!isValidProgressMemberId(session.id)||typeof session.token!=="string")throw new Error("CLASSROOM_SESSION_INVALID");
 return {member:session.id,token:session.token,entry:{className,token:session.token,name,avatarId:"robot"} satisfies SavedEntry};
}
// prettier-ignore
async function enterSaved(page: Page, poseRef: {current:Pose|null}) {
 poseRef.current=null;await page.goto("/student/");await button(page,"시작하기").tap();await button(page,"다음").tap();await button(page,"선택").tap();
 await finishStudentWelcome(page);await expect(page.getByRole("group",{name:"이동 조이스틱"})).toBeVisible();
 await expect.poll(()=>poseRef.current!==null).toBe(true);
}
// prettier-ignore
async function copyLedger(page: Page, from: string, to: string) {
 await page.evaluate(({from,to})=>{const key=Object.keys(localStorage).find((item)=>item.includes("rewards")&&item.endsWith("."+from));if(!key)throw new Error("FOUNTAIN_LEDGER_SOURCE_MISSING");localStorage.setItem(key.slice(0,-from.length)+to,localStorage.getItem(key)!);},{from,to});
}
// prettier-ignore
test("분수대: 일곱 파츠 획득부터 같은 학급 전시까지", async ({ page }) => {
 const poseRef:{current:Pose|null}={current:null};
 page.on("request",(request)=>{if(request.method()!=="POST"||!request.url().endsWith("/api/classroom/presence"))return;try{const body=request.postDataJSON() as (Pose&{area?:string})|null;if(body?.area==="village"&&[body.x,body.z,body.yaw].every(Number.isFinite))poseRef.current={x:body.x,z:body.z,yaw:body.yaw};}catch{return;}});
 const student=await createVillageTouchStudent(page);const member=await activeMemberId(page);const cdp=await page.context().newCDPSession(page);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("boxcraft.classroom.student.v1")??"null") as SavedEntry|null);if(!saved)throw new Error("CLASSROOM_ENTRY_MISSING");
 const token=saved.token;const empty=await page.request.post("/api/classroom/work-list",{data:{token}});expect(empty.ok()).toBe(true);const emptyBody=(await empty.json()) as {works?:unknown[]};expect(emptyBody.works).toEqual([]);
 expect((await ledger(page,member)).count).toBe(0);expect(await page.evaluate(()=>Object.keys(localStorage).some((key)=>key.startsWith("boxcraft.workshop.found-parts")))).toBe(false);
 await openWorkshop(student,"SOLID");await solidFlow(page);await enterSaved(page,poseRef);
 await openWorkshop(student,"SKETCH");await sketchFlow(page,member);await enterSaved(page,poseRef);
 await openWorkshop(student,"FACES");await facesFlow(page,member);await enterSaved(page,poseRef);
 await openWorkshop(student,"NET-C");await verifyNetWorkshopFlow(page,"NET-C",member);await enterSaved(page,poseRef);
 await openWorkshop(student,"NET-R");await verifyNetWorkshopFlow(page,"NET-R",member);await enterSaved(page,poseRef);
 await expectRewards(page,member);await expectProgress(page,member);
 poseRef.current=null;await page.reload();await button(page,"시작하기").tap();await button(page,"다음").tap();await button(page,"선택").tap();await finishStudentWelcome(page);await expect.poll(()=>poseRef.current!==null).toBe(true);
 expect(await activeMemberId(page)).toBe(member);await expectRewards(page,member);await expectProgress(page,member);
 const soloRewards=await page.evaluate(()=>{const raw=localStorage.getItem("boxcraft.workshop.rewards.v1");if(raw===null)return true;const value=JSON.parse(raw) as {rewardIds?:unknown[]};return Array.isArray(value.rewardIds)&&value.rewardIds.length===0;});expect(soloRewards).toBe(true);
 const guide=page.getByTestId("fountain-guide");await expect(guide).toContainText("일곱 파츠를 모두 모았어요. 분수대로 가 보세요.");
 await walkFountain(page,cdp,poseRef,"조립 시작");await expect(guide).toContainText("분수대에서 조립을 시작할 수 있어요.");await button(page,"조립 시작").tap();
 await expect(page.getByTestId("fountain-assembly")).toBeVisible();const part=findRewardPartSeed("boxcraft-fountain-part-7");if(!part)throw new Error("FOUNTAIN_PART_MISSING");
 await page.evaluate(({id,color})=>{const key=Object.keys(localStorage).find((item)=>item.includes("rewards")&&item.includes("member."));if(!key)throw new Error("FOUNTAIN_LEDGER_MISSING");const value=JSON.parse(localStorage.getItem(key)!) as {parts?:{id:string,faces?:object}[]};const target=value.parts?.find((item)=>item.id===id);if(!target)throw new Error("FOUNTAIN_PART_MISSING");target.faces={top:{color,strokes:[{color:"#1d4ed8",points:[{x:0.2,y:0.3},{x:0.8,y:0.7}]}]}};localStorage.setItem(key,JSON.stringify(value));},{id:part.id,color:"#d1495b"});
 poseRef.current=null;await page.reload();await button(page,"시작하기").tap();await button(page,"다음").tap();await button(page,"선택").tap();await finishStudentWelcome(page);await expect.poll(()=>poseRef.current!==null).toBe(true);
 await walkFountain(page,cdp,poseRef,"조립 시작");await button(page,"조립 시작").tap();
 const assembly=page.getByTestId("fountain-assembly");await placePart(page,part.id,1,4);await expect(assembly).toHaveAttribute("data-placement-count","1");
 const point=(await floorPoint(page,1,1));await page.touchscreen.tap(point.x,point.y);await expect(assembly).toHaveAttribute("data-preview-state","valid");
 await page.getByTestId("fountain-rotate").tap();await expect(page.getByTestId("fountain-rotation")).toHaveText("90°");await expect(assembly).toHaveAttribute("data-preview-state","invalid");await expect(page.getByTestId("fountain-confirm")).toBeDisabled();
 await page.getByTestId("fountain-rotate").tap();await expect(assembly).toHaveAttribute("data-preview-state","valid");await page.getByTestId("fountain-confirm").tap();await expect(assembly).toHaveAttribute("data-placement-count","2");
 await page.getByTestId("fountain-undo").tap();await expect(assembly).toHaveAttribute("data-placement-count","1");
 const again=await floorPoint(page,1,1);await page.touchscreen.tap(again.x,again.y);await expect(assembly).toHaveAttribute("data-preview-state","valid");await page.getByTestId("fountain-confirm").tap();await expect(assembly).toHaveAttribute("data-placement-count","2");
 let registerCount=0;let failRegister=true;const bodies:WorkBody[]=[];
 await page.route("**/api/classroom/work-register",async(route)=>{registerCount+=1;const body=route.request().postDataJSON() as WorkBody;bodies.push({title:body.title,placements:body.placements,parts:body.parts});if(failRegister){failRegister=false;await route.fulfill({status:500,contentType:"application/json",body:JSON.stringify({message:"WORK_STORAGE_FAILED"})});}else await route.continue();});
 const title=page.getByTestId("fountain-title");await title.fill("   ");await page.getByTestId("fountain-register").tap();await expect(page.getByTestId("fountain-error")).toContainText("작품 이름을 입력해 주세요.");expect(registerCount).toBe(0);
 await title.fill("분수대 첫 작품");await page.getByTestId("fountain-register").tap();await expect(page.getByTestId("fountain-error")).toContainText("WORK_STORAGE_FAILED");await expect(title).toHaveValue("분수대 첫 작품");await expect(assembly).toHaveAttribute("data-placement-count","2");
 await page.getByTestId("fountain-register").tap();await expect(assembly).toHaveCount(0);expect(registerCount).toBe(2);const registered=bodies.at(-1)!;const placements=registered.placements as {id:string,partId:string,position:{x:number,y:number,z:number},rotation:number}[];
 expect(placements).toHaveLength(2);expect(new Set(placements.map((item)=>item.id)).size).toBe(2);expect(new Set(placements.map((item)=>JSON.stringify(item.position))).size).toBe(2);expect(placements.map((item)=>item.rotation).sort()).toEqual([0,2]);expect(placements.every((item)=>item.partId===part.id)).toBe(true);
 const snapshots=registered.parts as {id:string,faces?:{top?:{color?:string,strokes?:unknown[]}}}[];expect(snapshots).toHaveLength(1);expect(snapshots[0]?.id).toBe(part.id);expect(snapshots[0]?.faces?.top?.color).toBe("#d1495b");expect((snapshots[0]?.faces?.top?.strokes??[]).length).toBe(1);
 const second=await joinStudent(page,saved.className,"바람");expect((await ledger(page,second.member)).count).toBe(0);await copyLedger(page,member,second.member);await page.evaluate((entry)=>localStorage.setItem("boxcraft.classroom.student.v1",JSON.stringify(entry)),second.entry);
 poseRef.current=null;await enterSaved(page,poseRef);expect(await activeMemberId(page)).toBe(second.member);await walkFountain(page,cdp,poseRef,"조립 시작");await button(page,"조립 시작").tap();await placePart(page,part.id,4,4);await page.getByTestId("fountain-title").fill("분수대 둘째 작품");await page.getByTestId("fountain-register").tap();await expect(page.getByTestId("fountain-assembly")).toHaveCount(0);
 const viewer=await joinStudent(page,saved.className,"구름");expect((await ledger(page,viewer.member)).count).toBe(0);await page.evaluate((entry)=>localStorage.setItem("boxcraft.classroom.student.v1",JSON.stringify(entry)),viewer.entry);
 poseRef.current=null;await enterSaved(page,poseRef);await walkFountain(page,cdp,poseRef,"명예의 전당 열기");await button(page,"명예의 전당 열기").tap();
 const hall=page.getByTestId("fountain-hall");const sceneLocator=page.locator("[data-testid=\"fountain-readonly-scene\"], .fountain-hall__model canvas");const scene=sceneLocator.first();
 const workTitle=page.locator("[data-testid=\"fountain-work-title\"], .fountain-hall__title").first();const workAuthor=page.locator("[data-testid=\"fountain-work-author\"], .fountain-hall__author").first();
 const next=page.locator("[data-testid=\"fountain-next-work\"], [aria-label=\"다음 작품\"]").first();const previous=page.locator("[data-testid=\"fountain-prev-work\"], [aria-label=\"이전 작품\"]").first();
 await expect(hall).toBeVisible();await expect(scene).toHaveAttribute("data-mode","hall");await expect(scene).toHaveAttribute("data-state","ready");expect(await sceneLocator.count()).toBe(1);
 const sceneBox=(await scene.boundingBox())!;const stageBox=(await page.locator(".fountain-hall__stage").boundingBox())!;expect(sceneBox.width).toBeGreaterThan(stageBox.width*0.5);expect(Math.abs((sceneBox.x+sceneBox.width/2)-(stageBox.x+stageBox.width/2))).toBeLessThan(40);
 const titleBox=(await workTitle.boundingBox())!;const authorBox=(await workAuthor.boundingBox())!;expect(Math.abs((titleBox.y+titleBox.height/2)-(authorBox.y+authorBox.height/2))).toBeLessThan(4);expect(titleBox.y+titleBox.height).toBeLessThan(sceneBox.y);
 const pixels=await scene.screenshot();await page.waitForTimeout(800);expect((await scene.screenshot()).equals(pixels)).toBe(false);
 const pair=async()=>[await workTitle.innerText(),await workAuthor.innerText()] as const;const firstPair=await pair();
 await next.tap();await expect.poll(async()=>(await pair())[0]!==firstPair[0]).toBe(true);const secondPair=await pair();expect(secondPair[0]!==firstPair[0]&&secondPair[1]!==firstPair[1]).toBe(true);expect(await sceneLocator.count()).toBe(1);
 await next.tap();await expect.poll(async()=>(await pair())[0]===firstPair[0]).toBe(true);await previous.tap();await expect.poll(async()=>(await pair())[0]===secondPair[0]).toBe(true);await previous.tap();await expect.poll(async()=>(await pair())[0]===firstPair[0]).toBe(true);expect(await sceneLocator.count()).toBe(1);
 const listResponse=await page.request.post("/api/classroom/work-list",{data:{token:viewer.token}});expect(listResponse.ok()).toBe(true);const list=(await listResponse.json()) as {works:{workId:string,title:string,authorName:string}[]};expect(list.works).toHaveLength(2);
 expect(new Set(list.works.map((work)=>work.title))).toEqual(new Set(["분수대 첫 작품","분수대 둘째 작품"]));const firstWork=list.works.find((work)=>work.title==="분수대 첫 작품");if(!firstWork)throw new Error("FOUNTAIN_WORK_MISSING");
 const detailResponse=await page.request.post("/api/classroom/work-detail",{data:{token:viewer.token,workId:firstWork.workId}});expect(detailResponse.ok()).toBe(true);const detail=(await detailResponse.json()) as {placements?:unknown[],parts?:{faces?:{top?:{color?:string,strokes?:unknown[]}}}[]};expect(detail.placements).toHaveLength(2);expect(detail.parts?.[0]?.faces?.top?.color).toBe("#d1495b");expect((detail.parts?.[0]?.faces?.top?.strokes??[]).length).toBe(1);
 const outsiderToken=(await (await page.request.post("/api/classroom/create",{data:{className:"다른학급",name:"구름",avatarId:"robot"}})).json()) as {token:string};const blocked=await page.request.post("/api/classroom/work-detail",{data:{token:outsiderToken.token,workId:firstWork.workId}});expect(blocked.status()).toBe(401);
});
