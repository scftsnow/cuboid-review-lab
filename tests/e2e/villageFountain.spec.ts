import { verifyFacesWorkshopFlow } from "./villageFacesWorkshopFlow";
import { verifySketchWorkshopFlow } from "./villageSketchWorkshopFlow";
import { expect, test, type Page } from "@playwright/test";
import { PerspectiveCamera, Vector3 } from "three";
import { FOUNTAIN_PART_SCALE } from "../../src/village/fountainPartMesh";
import {
  observeVillagePose,
  walkFountain,
  type VillagePose,
} from "./villageFountainWalk";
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
import { expectWorkshopRewardBoxes } from "./workshopRewardBoxes";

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
 await expect(heading(page,"두 도형 살펴보기")).toBeVisible();await button(page,"정육면체").tap();await button(page,"다음 활동").tap();
 const choices=page.getByRole("group",{name:"정답 고르기"});
 await choices.getByRole("button",{name:"그 외"}).tap();await expect(page.getByText("도형을 다시 살펴보고 골라 보세요.")).toBeVisible();await button(page,"확인").tap();
 await explanation(page,()=>choices.getByRole("button",{name:"직육면체"}).tap(),"직사각형 여섯 면이에요.","정답입니다");await button(page,"확인").tap();
 const cube=choices.getByRole("button",{name:"정육면체"});const cuboid=choices.getByRole("button",{name:"직육면체"});
 await cube.tap();await expect(cube).toHaveAttribute("aria-pressed","true");await expect(page.getByText("알맞은 이름을 하나 더 골라요.",{exact:true})).toBeVisible();
 await cube.tap();await expect(page.getByText("알맞은 이름을 하나 더 골라요.",{exact:true})).toBeVisible();
 await choices.getByRole("button",{name:"그 외"}).tap();await expect(page.getByText("도형을 다시 살펴보고 골라 보세요.")).toBeVisible();await button(page,"확인").tap();
 await explanation(page,()=>cuboid.tap(),"모든 면이 같은 정사각형이라 정육면체이자 직육면체예요.");await expect(choices.locator('button[aria-pressed="true"]')).toHaveCount(2);
 await button(page,"확인").tap();
 for(const [problem,text] of [[3,"직사각형 여섯 면이 아니에요."],[4,"삼각형 면이 있는 기둥이에요."]] as const){await expect(page.getByText(`문제 ${problem} / 4`,{exact:true})).toBeVisible();await explanation(page,()=>choices.getByRole("button",{name:"그 외"}).tap(),text);await button(page,"확인").tap();}
 await verifyWorkshopPartTouches(page);
}
async function sketchFlow(page: Page, member: string) {
  await verifySketchWorkshopFlow(page, async () => {
    expect((await ledger(page, member)).count).toBe(2);
  });
}
async function facesFlow(page: Page, member: string) {
  await verifyFacesWorkshopFlow(page, async () => {
    expect((await ledger(page, member)).count).toBe(4);
  });
}
// prettier-ignore
async function openWorkshop(student: VillageTouchStudent, topic: WorkshopTopic) {
 await expect(async()=>student.openWorkshop(topic)).toPass({timeout:150_000,intervals:[1000,2000,5000]});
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
 const assembly=page.getByTestId("fountain-assembly");const count=Number(await assembly.getAttribute("data-placement-count"));
 await expect(page.locator("[data-testid='fountain-canvas'][data-mode='assembly']")).toHaveAttribute("data-state","ready");
 await page.locator(`[data-testid="fountain-part"][data-part-id="${partId}"]`).tap();
 for(let i=0;i<turns;i+=1)await page.getByTestId("fountain-rotate").tap();
 const point=await floorPoint(page,cellX,cellZ);await page.touchscreen.tap(point.x,point.y);
 await expect(assembly).toHaveAttribute("data-placement-count",String(count+1));
}
// prettier-ignore
async function previewGhost(page: Page, cellX: number, cellZ: number, valid: "valid" | "invalid") {
 const point=await floorPoint(page,cellX,cellZ);await page.mouse.move(0,0);await page.mouse.move(point.x,point.y);
 const ghost=page.getByTestId("fountain-ghost");await expect(ghost).toBeVisible();await expect(ghost).toHaveAttribute("data-valid",valid);return point;
}
// prettier-ignore
async function joinStudent(page: Page, className: string, name: string) {
 const response=await page.request.post("/api/classroom/join",{data:{className,name,avatarId:"robot"}});expect(response.ok()).toBe(true);
 const session=(await response.json()) as {id?:unknown,token?:unknown};if(!isValidProgressMemberId(session.id)||typeof session.token!=="string")throw new Error("CLASSROOM_SESSION_INVALID");
 return {member:session.id,token:session.token,entry:{className,token:session.token,name,avatarId:"robot"} satisfies SavedEntry};
}
// prettier-ignore
async function enterSaved(page: Page, poseRef: VillagePose) {
 poseRef.current=null;await page.goto("/student/");await button(page,"시작하기").tap();await button(page,"다음").tap();await button(page,"선택").tap();
 await finishStudentWelcome(page);await expect(page.getByRole("group",{name:"이동 조이스틱"})).toBeVisible();
 await expect.poll(()=>poseRef.current!==null).toBe(true);
}
// prettier-ignore
async function copyLedger(page: Page, from: string, to: string, kind: "rewards" | "progress" = "rewards") {
 await page.evaluate(({from,to,kind})=>{const key=Object.keys(localStorage).find((item)=>item.includes(kind)&&item.endsWith("."+from));if(!key)throw new Error("FOUNTAIN_LEDGER_SOURCE_MISSING");localStorage.setItem(key.slice(0,-from.length)+to,localStorage.getItem(key)!);},{from,to,kind});
}
// prettier-ignore
test("분수대: 박스 열 개 획득부터 같은 학급 전시까지", async ({ page }, info) => {
 const poseRef=observeVillagePose(page);
 const student=await createVillageTouchStudent(page);const member=await activeMemberId(page);const cdp=await page.context().newCDPSession(page);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("boxcraft.classroom.student.v1")??"null") as SavedEntry|null);if(!saved)throw new Error("CLASSROOM_ENTRY_MISSING");
 const token=saved.token;const empty=await page.request.post("/api/classroom/work-list",{data:{token}});expect(empty.ok()).toBe(true);const emptyBody=(await empty.json()) as {works?:unknown[]};expect(emptyBody.works).toEqual([]);
 expect((await ledger(page,member)).count).toBe(0);expect(await page.evaluate(()=>Object.keys(localStorage).some((key)=>key.startsWith("boxcraft.workshop.found-parts")))).toBe(false);
 await openWorkshop(student,"SOLID");await solidFlow(page);await expectWorkshopRewardBoxes(page,"SOLID");await page.screenshot({path:info.outputPath("reward-solid.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"SKETCH");await sketchFlow(page,member);await expectWorkshopRewardBoxes(page,"SKETCH");await page.screenshot({path:info.outputPath("reward-sketch.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"FACES");await facesFlow(page,member);await expectWorkshopRewardBoxes(page,"FACES");await page.screenshot({path:info.outputPath("reward-faces.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"NET-C");await verifyNetWorkshopFlow(page,"NET-C",member);await expectWorkshopRewardBoxes(page,"NET-C");await page.screenshot({path:info.outputPath("reward-net-c.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"NET-R");await verifyNetWorkshopFlow(page,"NET-R",member);await expectWorkshopRewardBoxes(page,"NET-R");await page.screenshot({path:info.outputPath("reward-net-r.png")});await enterSaved(page,poseRef);
 await expectRewards(page,member);await expectProgress(page,member);
 poseRef.current=null;await page.reload();await button(page,"시작하기").tap();await button(page,"다음").tap();await button(page,"선택").tap();await finishStudentWelcome(page);await expect.poll(()=>poseRef.current!==null).toBe(true);
 expect(await activeMemberId(page)).toBe(member);await expectRewards(page,member);await expectProgress(page,member);
 const soloRewards=await page.evaluate(()=>{const raw=localStorage.getItem("boxcraft.workshop.rewards.v1");if(raw===null)return true;const value=JSON.parse(raw) as {rewardIds?:unknown[]};return Array.isArray(value.rewardIds)&&value.rewardIds.length===0;});expect(soloRewards).toBe(true);
 const guide=page.getByTestId("fountain-guide");await expect(guide).toContainText("박스 10개를 모두 모았어요. 분수대로 가 보세요.");
 await walkFountain(page,cdp,poseRef,"조립 시작");await expect(guide).toContainText("분수대에서 조립을 시작할 수 있어요.");
 await button(page,"작품 전시장 열기").tap();await button(page,"내 박스 꾸미기").tap();
 const part=findRewardPartSeed("boxcraft-fountain-part-7");if(!part)throw new Error("FOUNTAIN_PART_MISSING");
 const picker=page.getByRole("group",{name:"꾸밀 박스 선택"});await expect(picker.getByRole("button")).toHaveCount(10);
 await picker.locator(`[data-reward-part-id="${part.id}"]`).tap();await button(page,"면 색칠").tap();await page.getByLabel("색상",{exact:true}).fill("#d1495b");
 const editCanvas=(await page.locator(".fountain-edit canvas").boundingBox())!;await page.touchscreen.tap(editCanvas.x+editCanvas.width/2,editCanvas.y+editCanvas.height/2);
 await button(page,"저장").tap();await expect(page.getByText("박스를 저장했어요.")).toBeVisible();
 const colors=(faces?:Record<string,{color?:string}>)=>Object.values(faces??{}).map((face)=>face.color);
 expect(colors((await ledger(page,member)).parts.find(({id})=>id===part.id)?.faces)).toContain("#d1495b");
 await button(page,"작업대 닫기").tap();await button(page,"조립 시작").tap();
 const assembly=page.getByTestId("fountain-assembly");await expect(assembly).toBeInViewport({ratio:0.9});
 const partButton=(id:string)=>page.locator(`[data-testid="fountain-part"][data-part-id="${id}"]`);
 await expect(page.getByTestId("fountain-part")).toHaveCount(10);
 await expect(partButton(part.id).locator(".fountain-assembly__part-swatch")).toHaveCSS("background-color","rgb(209, 73, 91)");
 await expect(page.getByTestId("fountain-part").first()).toBeInViewport({ratio:0.7});await expect(page.getByTestId("fountain-confirm")).toHaveCount(0);
 await partButton(part.id).tap();const firstPoint=await previewGhost(page,1,4,"valid");await page.touchscreen.tap(firstPoint.x,firstPoint.y);
 await expect(assembly).toHaveAttribute("data-placement-count","1");await expect(partButton(part.id)).toBeEnabled();
 await page.setViewportSize({width:1024,height:768});await button(page,"박스 꾸미기").tap();
 for(const label of ["돌리기","그리기","면 색칠"]){const control=button(page,label);await expect(control).toBeVisible();expect(await control.evaluate((element)=>element.scrollWidth<=element.clientWidth)).toBe(true);}
 await button(page,"저장하고 조립으로").tap();await page.setViewportSize({width:820,height:1180});
 await expect(assembly).toHaveAttribute("data-placement-count","1");
 const title=page.getByTestId("fountain-title");await title.fill("임시 작품");
 await button(page,"조립 닫기").tap();await button(page,"조립 시작").tap();
 await expect(assembly).toHaveAttribute("data-placement-count","1");await expect(title).toHaveValue("임시 작품");
 const budget=page.getByTestId("fountain-budget");await expect(budget).toHaveText("1/10개 사용 · 9개 남음");
 await expect(page.locator("[data-testid='fountain-canvas'][data-mode='assembly']")).toHaveAttribute("data-state","ready");await partButton(part.id).tap();const noCopy=await floorPoint(page,6,1);await page.touchscreen.tap(noCopy.x,noCopy.y);await expect(assembly).toHaveAttribute("data-placement-count","1");
 await button(page,"박스 복사").tap();await button(page,"복사 취소").tap();await expect(budget).toHaveText("1/10개 사용 · 9개 남음");
 await button(page,"박스 복사").tap();await page.getByTestId("fountain-rotate").tap();await expect(page.getByTestId("fountain-rotation")).toHaveText("90°");
 let overlapPoint:{x:number,y:number}|null=null;
 scan:for(let cellX=0;cellX<=7;cellX+=1)for(let cellZ=0;cellZ<=7;cellZ+=1){
  const neutral=await floorPoint(page,0,0);await page.mouse.move(neutral.x,neutral.y);await page.waitForTimeout(25);
  const point=await floorPoint(page,cellX,cellZ);await page.mouse.move(point.x,point.y);await page.waitForTimeout(50);
  const validity=await page.locator("[data-testid='fountain-ghost']").evaluateAll(nodes=>nodes[0]?.getAttribute("data-valid")??null);
  if(validity!=="invalid")continue;
  await page.touchscreen.tap(point.x,point.y);await page.waitForTimeout(50);
  const error=page.getByTestId("fountain-error");
  if(await error.count()>0&&(await error.innerText()).includes("겹쳐요")){overlapPoint=point;break scan;}
 }
 expect(overlapPoint).not.toBeNull();await expect(assembly).toHaveAttribute("data-placement-count","1");await expect(budget).toHaveText("1/10개 사용 · 9개 남음");
 const secondPoint=await previewGhost(page,6,1,"valid");await page.touchscreen.tap(secondPoint.x,secondPoint.y);await expect(assembly).toHaveAttribute("data-placement-count","2");await expect(budget).toHaveText("2/10개 사용 · 8개 남음");
 await page.getByTestId("fountain-undo").tap();await expect(assembly).toHaveAttribute("data-placement-count","1");await expect(partButton(part.id)).toBeEnabled();await expect(budget).toHaveText("1/10개 사용 · 9개 남음");
 await partButton(part.id).tap();await button(page,"박스 복사").tap();await page.getByTestId("fountain-rotate").tap();const repeated=await previewGhost(page,6,1,"valid");await page.touchscreen.tap(repeated.x,repeated.y);await expect(assembly).toHaveAttribute("data-placement-count","2");
 let registerCount=0;let failRegister=true;const bodies:WorkBody[]=[];
 await page.route("**/api/classroom/work-register",async(route)=>{registerCount+=1;const body=route.request().postDataJSON() as WorkBody;bodies.push({title:body.title,placements:body.placements,parts:body.parts});if(failRegister){failRegister=false;await route.fulfill({status:500,contentType:"application/json",body:JSON.stringify({message:"WORK_STORAGE_FAILED"})});}else await route.continue();});
 await title.fill("   ");await page.getByTestId("fountain-register").tap();await expect(page.getByTestId("fountain-error")).toContainText("작품 이름을 입력해 주세요.");expect(registerCount).toBe(0);
 await title.fill("분수대 첫 작품");await page.getByTestId("fountain-register").tap();await expect(page.getByTestId("fountain-error")).toContainText("WORK_STORAGE_FAILED");await expect(title).toHaveValue("분수대 첫 작품");await expect(assembly).toHaveAttribute("data-placement-count","2");
 await page.getByTestId("fountain-register").tap();await expect(assembly).toHaveCount(0);expect(registerCount).toBe(2);const registered=bodies.at(-1)!;const placements=registered.placements as {id:string,partId:string,position:{x:number,y:number,z:number},rotation:number}[];
 expect(placements).toHaveLength(2);expect(new Set(placements.map((item)=>item.id)).size).toBe(2);expect(new Set(placements.map((item)=>JSON.stringify(item.position))).size).toBe(2);expect(placements.map((item)=>item.rotation).sort((a,b)=>a-b)).toEqual([0,1]);expect(placements.map(({partId})=>partId)).toEqual([part.id,part.id]);
 const snapshots=registered.parts as {id:string,faces?:Record<string,{color?:string}>}[];expect(snapshots).toHaveLength(1);expect(snapshots[0].id).toBe(part.id);expect(colors(snapshots[0].faces)).toContain("#d1495b");
 await expect(page.getByRole("heading",{name:"작품을 등록했어요!"})).toBeVisible();await button(page,"내 작품 보기").tap();
 await expect(page.getByTestId("fountain-hall")).toBeInViewport({ratio:0.9});await expect(page.getByTestId("fountain-work-title")).toHaveText("분수대 첫 작품");await expect(page.getByTestId("fountain-readonly-scene")).toHaveAttribute("data-mode","hall");await expect(page.getByTestId("fountain-readonly-scene")).toHaveAttribute("data-state","ready");
 await button(page,"조립 시작").tap();await expect(assembly).toHaveAttribute("data-placement-count","0");await expect(title).toHaveValue("");await button(page,"조립 닫기").tap();await button(page,"닫기").tap();
 const second=await joinStudent(page,saved.className,"바람");expect((await ledger(page,second.member)).count).toBe(0);await copyLedger(page,member,second.member);await page.evaluate((entry)=>localStorage.setItem("boxcraft.classroom.student.v1",JSON.stringify(entry)),second.entry);
 poseRef.current=null;await enterSaved(page,poseRef);expect(await activeMemberId(page)).toBe(second.member);await walkFountain(page,cdp,poseRef,"작품 전시장 열기");await expect(button(page,"조립 시작")).toHaveCount(0);await copyLedger(page,member,second.member,"progress");await enterSaved(page,poseRef);await walkFountain(page,cdp,poseRef,"조립 시작");await button(page,"조립 시작").tap();await placePart(page,part.id,4,4);await page.getByTestId("fountain-title").fill("분수대 둘째 작품");await page.getByTestId("fountain-register").tap();await expect(page.getByTestId("fountain-assembly")).toHaveCount(0);
 await button(page,"내 작품 보기").tap();await expect(page.getByTestId("fountain-work-title")).toHaveText("분수대 둘째 작품");await button(page,"닫기").tap();
 const viewer=await joinStudent(page,saved.className,"구름");expect((await ledger(page,viewer.member)).count).toBe(0);await page.evaluate((entry)=>localStorage.setItem("boxcraft.classroom.student.v1",JSON.stringify(entry)),viewer.entry);
 poseRef.current=null;await enterSaved(page,poseRef);await walkFountain(page,cdp,poseRef,"작품 전시장 열기");await button(page,"작품 전시장 열기").tap();
 const hall=page.getByTestId("fountain-hall");const scene=page.getByTestId("fountain-readonly-scene");
 const workTitle=page.getByTestId("fountain-work-title");const workAuthor=page.getByTestId("fountain-work-author");
 const next=page.getByTestId("fountain-next-work");const previous=page.getByTestId("fountain-prev-work");
 await expect(hall).toBeVisible();await expect(heading(page,"작품 전시장")).toBeVisible();await expect(scene).toHaveAttribute("data-mode","hall");await expect(scene).toHaveAttribute("data-state","ready");expect(await scene.count()).toBe(1);
 const sceneBox=(await scene.boundingBox())!;const stageBox=(await page.locator(".fountain-hall__stage").boundingBox())!;expect(sceneBox.width).toBeGreaterThan(stageBox.width*0.5);expect(Math.abs((sceneBox.x+sceneBox.width/2)-(stageBox.x+stageBox.width/2))).toBeLessThan(40);
 const titleBox=(await workTitle.boundingBox())!;const authorBox=(await workAuthor.boundingBox())!;expect(Math.abs((titleBox.y+titleBox.height/2)-(authorBox.y+authorBox.height/2))).toBeLessThan(4);expect(titleBox.y+titleBox.height).toBeLessThan(sceneBox.y);
 const pixels=await scene.screenshot();await page.waitForTimeout(800);expect((await scene.screenshot()).equals(pixels)).toBe(false);
 const pair=async()=>[await workTitle.innerText(),await workAuthor.innerText()] as const;const firstPair=await pair();
 await next.tap();await expect.poll(async()=>(await pair())[0]!==firstPair[0]).toBe(true);const secondPair=await pair();expect(secondPair[0]!==firstPair[0]&&secondPair[1]!==firstPair[1]).toBe(true);expect(await scene.count()).toBe(1);
 await next.tap();await expect.poll(async()=>(await pair())[0]===firstPair[0]).toBe(true);await previous.tap();await expect.poll(async()=>(await pair())[0]===secondPair[0]).toBe(true);await previous.tap();await expect.poll(async()=>(await pair())[0]===firstPair[0]).toBe(true);expect(await scene.count()).toBe(1);
 const listResponse=await page.request.post("/api/classroom/work-list",{data:{token:viewer.token}});expect(listResponse.ok()).toBe(true);const list=(await listResponse.json()) as {works:{workId:string,title:string,authorName:string}[]};expect(list.works).toHaveLength(2);
 expect(new Set(list.works.map((work)=>work.title))).toEqual(new Set(["분수대 첫 작품","분수대 둘째 작품"]));const firstWork=list.works.find((work)=>work.title==="분수대 첫 작품");if(!firstWork)throw new Error("FOUNTAIN_WORK_MISSING");
 const detailResponse=await page.request.post("/api/classroom/work-detail",{data:{token:viewer.token,workId:firstWork.workId}});expect(detailResponse.ok()).toBe(true);const detail=(await detailResponse.json()) as {placements?:{id:string,partId:string,rotation:number}[],parts?:{id:string,faces?:Record<string,{color?:string}>}[]};expect(detail.placements).toHaveLength(2);expect(new Set(detail.placements?.map(({id})=>id)).size).toBe(2);expect(detail.placements?.map(({partId})=>partId)).toEqual([part.id,part.id]);expect(detail.placements?.map(({rotation})=>rotation).sort((a,b)=>a-b)).toEqual([0,1]);expect(colors(detail.parts?.find(({id})=>id===part.id)?.faces)).toContain("#d1495b");
 const outsiderToken=(await (await page.request.post("/api/classroom/create",{data:{className:"다른학급",name:"구름",avatarId:"robot"}})).json()) as {token:string};const blocked=await page.request.post("/api/classroom/work-detail",{data:{token:outsiderToken.token,workId:firstWork.workId}});expect(blocked.status()).toBe(401);
 const paidCopies=Array.from({length:11},(_,i)=>({...placements[0],id:"paid-"+i,position:{x:4*(i%2),y:2*Math.floor(i/6),z:3*(Math.floor(i/2)%3)}}));
 const registerPaidCopies=(count:number)=>page.request.post("/api/classroom/work-register",{data:{token,title:"박스 한도",parts:snapshots,placements:paidCopies.slice(0,count)}});
 expect((await registerPaidCopies(11)).status()).toBe(400);expect((await registerPaidCopies(10)).ok()).toBe(true);
});
