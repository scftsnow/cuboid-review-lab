import { expect, type CDPSession, type Page } from "@playwright/test";
import { FOUNTAIN_CENTER } from "../../src/village/villageBuildings";
import { VILLAGE_WALK_SPEED } from "../../src/village/villageMotion";

type Pose = { x: number; z: number; yaw: number };
export type VillagePose = { current: Pose | null };
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

export function waitForVillagePresence(page: Page) {
  return page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith("/api/classroom/presence") &&
      request.postDataJSON()?.area === "village",
    { timeout: 4_000 },
  );
}

export function observeVillagePose(page: Page): VillagePose {
  const poseRef: VillagePose = { current: null };
  page.on("request", (request) => {
    if (
      request.method() !== "POST" ||
      !request.url().endsWith("/api/classroom/presence")
    )
      return;
    const body = request.postDataJSON() as (Pose & { area?: string }) | null;
    if (
      body?.area === "village" &&
      [body.x, body.z, body.yaw].every(Number.isFinite)
    )
      poseRef.current = { x: body.x, z: body.z, yaw: body.yaw };
  });
  return poseRef;
}

// prettier-ignore
async function dragJoystick(page: Page, cdp: CDPSession, dx: number, dy: number, wait: number) {
 const stick=page.getByRole("group",{name:"이동 조이스틱"});const box=(await stick.boundingBox())!;const center={x:box.x+box.width/2,y:box.y+box.height/2};
 await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[center]});
 try{await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:center.x+dx,y:center.y+dy}]});await page.waitForTimeout(wait);}finally{await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
 await page.waitForTimeout(260);
}
// prettier-ignore
async function goTo(page: Page, cdp: CDPSession, poseRef: {current:Pose|null}, x: number, z: number, near = 0.9, action?: string) {
 for(let i=0;i<42;i+=1){if(action && await button(page,action).isVisible())return;const here=poseRef.current;if(!here){await page.waitForTimeout(260);continue;}const [dx,dz]=[x-here.x,z-here.z];if(Math.hypot(dx,dz)<near)return;
  const heading=Math.atan2(dx,dz);const error=Math.atan2(Math.sin(heading-here.yaw),Math.cos(heading-here.yaw));
  if(Math.abs(error)>0.15){const strength=Math.abs(error)<0.35?16:37;const wait=Math.min(630,Math.max(100,(Math.abs(error)/2.7)*1000+65));await dragJoystick(page,cdp,error>0?-strength:strength,0,wait);}
  else{const wait=Math.min(1050,Math.max(125,((Math.hypot(dx,dz)-0.18)/VILLAGE_WALK_SPEED)*1000+45));await dragJoystick(page,cdp,0,-42,wait);}}
 throw new Error("FOUNTAIN_WALK_FAILED");
}
// prettier-ignore
export async function walkFountain(page: Page, cdp: CDPSession, poseRef: {current:Pose|null}, action: string) {
 if(await button(page,action).isVisible())return;
 const here=poseRef.current;if(!here)throw new Error("FOUNTAIN_POSE_MISSING");
 await goTo(page,cdp,poseRef,0,here.z,1.4);await goTo(page,cdp,poseRef,0,FOUNTAIN_CENTER.z+1.8,1.4);
 await goTo(page,cdp,poseRef,FOUNTAIN_CENTER.x-1.95,FOUNTAIN_CENTER.z,0.65,action);
 await expect(button(page,action),`분수대 도착 위치 ${JSON.stringify(poseRef.current)}`).toBeVisible();
}
