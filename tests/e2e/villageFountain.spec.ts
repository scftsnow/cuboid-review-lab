import { verifyFacesWorkshopFlow } from "./villageFacesWorkshopFlow";
import { verifySketchWorkshopFlow } from "./villageSketchWorkshopFlow";
import { expect, test, type Page } from "@playwright/test";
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
import { verifyFountainBuilder } from "./fountainBuilderFlow";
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
 await expect(page.locator("main.village")).toHaveAttribute("data-next-workshop","SOLID");
 await openWorkshop(student,"SOLID");await solidFlow(page);await expectWorkshopRewardBoxes(page,"SOLID");await page.screenshot({path:info.outputPath("reward-solid.png")});await enterSaved(page,poseRef);
 await expect(page.locator("main.village")).toHaveAttribute("data-next-workshop","SKETCH");
 await openWorkshop(student,"SKETCH");await sketchFlow(page,member);await expectWorkshopRewardBoxes(page,"SKETCH");await page.screenshot({path:info.outputPath("reward-sketch.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"FACES");await facesFlow(page,member);await expectWorkshopRewardBoxes(page,"FACES");await page.screenshot({path:info.outputPath("reward-faces.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"NET-C");await verifyNetWorkshopFlow(page,"NET-C",member);await expectWorkshopRewardBoxes(page,"NET-C");await page.screenshot({path:info.outputPath("reward-net-c.png")});await enterSaved(page,poseRef);
 await openWorkshop(student,"NET-R");await verifyNetWorkshopFlow(page,"NET-R",member);await expectWorkshopRewardBoxes(page,"NET-R");await page.screenshot({path:info.outputPath("reward-net-r.png")});await enterSaved(page,poseRef);
 await expectRewards(page,member);await expectProgress(page,member);
 await expect(page.locator("main.village")).not.toHaveAttribute("data-next-workshop");
 poseRef.current=null;await page.reload();await button(page,"시작하기").tap();await button(page,"다음").tap();await button(page,"선택").tap();await finishStudentWelcome(page);await expect.poll(()=>poseRef.current!==null).toBe(true);
 expect(await activeMemberId(page)).toBe(member);await expectRewards(page,member);await expectProgress(page,member);
 const soloRewards=await page.evaluate(()=>{const raw=localStorage.getItem("boxcraft.workshop.rewards.v1");if(raw===null)return true;const value=JSON.parse(raw) as {rewardIds?:unknown[]};return Array.isArray(value.rewardIds)&&value.rewardIds.length===0;});expect(soloRewards).toBe(true);
 const guide=page.getByTestId("fountain-guide");await expect(guide).toContainText("박스 10개를 모두 모았어요. 분수대로 가 보세요.");
 await walkFountain(page,cdp,poseRef,"조립 시작");await expect(guide).toContainText("분수대에서 조립을 시작할 수 있어요.");
 const workId=await verifyFountainBuilder(page,member,token);
 const viewer=await joinStudent(page,saved.className,"구름");expect((await ledger(page,viewer.member)).count).toBe(0);await copyLedger(page,member,viewer.member);await page.evaluate((entry)=>localStorage.setItem("boxcraft.classroom.student.v1",JSON.stringify(entry)),viewer.entry);
 await enterSaved(page,poseRef);await walkFountain(page,cdp,poseRef,"작품 전시장 열기");await expect(button(page,"조립 시작")).toHaveCount(0);await button(page,"작품 전시장 열기").tap();
 await expect(page.getByTestId("fountain-readonly-scene")).toHaveAttribute("data-state","ready");await expect(button(page,"내 작품 수정")).toHaveCount(0);await expect(page.getByRole("button",{name:/작품 삭제/})).toHaveCount(0);await expect(button(page,"새 작품 만들기")).toHaveCount(0);
 const update=await page.request.post("/api/classroom/work-update",{data:{token:viewer.token,workId}});expect(update.status()).toBe(403);
 const outsider=(await (await page.request.post("/api/classroom/create",{data:{className:"다른학급",name:"구름",avatarId:"robot"}})).json()) as {token:string};const blocked=await page.request.post("/api/classroom/work-detail",{data:{token:outsider.token,workId}});expect(blocked.status()).toBe(401);
});
