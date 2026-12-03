import { expect, type Page } from "@playwright/test";
import { deleteGalleryWork } from "./classroomGalleryActions";
import { Vector3 } from "three";
import type {
  ClassroomWorkDetail,
  ClassroomWorkListResponse,
} from "../../src/classroom/classroomWorkContract";
import type {
  FountainBox,
  FountainDraft,
} from "../../src/village/fountainDraftStorage";

import { verifyFountainBoxCopy } from "./fountainBoxCopy";
import { verifyFountainToolRows } from "./fountainBuilderLayout";
import { countModelPixels, drag, project } from "./fountainBuilderTouch";
import {
  verifyBoxDeletion,
  verifyFountainCornerControls,
} from "./fountainCornerControls";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const surface = (page: Page) => page.locator('canvas[data-mode="assembly"]');
const title = (page: Page) => page.getByTestId("fountain-title");
async function draft(page: Page, memberId: string): Promise<FountainDraft> {
  return page.evaluate(
    (id) =>
      JSON.parse(
        localStorage.getItem("boxcraft.fountain.draft.v1.member." + id) ??
          '{"title":"","placements":[]}',
      ),
    memberId,
  );
}

function topOf({ origin, size }: FountainBox): Vector3 {
  return new Vector3(
    origin.x + (size.width - 1) / 2,
    origin.y + size.height - 0.5,
    origin.z + (size.depth - 1) / 2,
  );
}

async function putBox(page: Page, position: Vector3) {
  await button(page, "박스 추가").tap();
  const canvas = surface(page);
  await expect(canvas).toHaveAttribute("data-state", "ready");
  const [start, end] = await Promise.all([
    project(canvas, new Vector3(8, -0.5, 5)),
    project(canvas, position),
  ]);
  await drag(page, start, end);
}

async function readWork(
  page: Page,
  token: string,
  workId: string,
): Promise<ClassroomWorkDetail> {
  const response = await page.request.post("/api/classroom/work-detail", {
    data: { token, workId },
  });
  expect(response.ok()).toBe(true);
  return response.json();
}

export async function verifyFountainBuilder(
  page: Page,
  memberId: string,
  token: string,
) {
  const window = page.viewportSize()!;
  await page.setViewportSize({ width: 1024, height: 768 });
  await button(page, "조립 시작").tap();
  const canvas = surface(page);
  await verifyFountainToolRows(page);
  await putBox(page, new Vector3(5, -0.5, 4));
  await expect
    .poll(async () => (await draft(page, memberId)).placements.length)
    .toBe(1);
  const [first] = (await draft(page, memberId)).placements;
  await expect(button(page, "박스 회전")).toHaveCount(0);
  await verifyFountainCornerControls(
    page,
    canvas,
    first,
    async () => (await draft(page, memberId)).placements[0],
  );
  await button(page, "실행 취소").tap();
  await expect
    .poll(async () => (await draft(page, memberId)).placements[0].size.height)
    .toBe(first.size.height);
  await button(page, "다시 실행").tap();
  await expect
    .poll(async () => (await draft(page, memberId)).placements[0].size.height)
    .toBe(first.size.height + 1);

  const [tall] = (await draft(page, memberId)).placements;
  await drag(
    page,
    await project(canvas, topOf(tall)),
    await project(canvas, new Vector3(3, -0.5, 5)),
  );
  await expect
    .poll(async () => (await draft(page, memberId)).placements[0].origin.x)
    .toBeLessThan(first.origin.x);
  const [moved] = (await draft(page, memberId)).placements;
  const face = topOf(moved);
  await button(page, "색칠").tap();
  await page.getByLabel("색상", { exact: true }).fill("#2233aa");
  const pixel = await project(canvas, face);
  await page.touchscreen.tap(pixel.x, pixel.y);
  await expect
    .poll(
      async () => (await draft(page, memberId)).placements[0].faces?.top?.color,
    )
    .toBe("#2233aa");
  await button(page, "그리기").tap();
  await page.getByLabel("색상", { exact: true }).fill("#efb055");
  await drag(
    page,
    await project(canvas, face.clone().add(new Vector3(-0.2, 0, 0))),
    await project(canvas, face.clone().add(new Vector3(0.2, 0, 0))),
  );
  await expect
    .poll(
      async () =>
        (await draft(page, memberId)).placements[0].faces?.top?.strokes.length,
    )
    .toBe(1);

  await verifyFountainBoxCopy(
    page,
    canvas,
    async () => (await draft(page, memberId)).placements,
  );
  await putBox(page, face);
  await expect
    .poll(async () => (await draft(page, memberId)).placements[1]?.origin.y)
    .toBe(moved.size.height);
  await verifyBoxDeletion(
    page,
    async () => (await draft(page, memberId)).placements,
  );
  await title(page).fill("분수대 첫 작품");
  await button(page, "조립 닫기").tap();
  await button(page, "조립 시작").tap();
  await expect(title(page)).toHaveValue("분수대 첫 작품");
  await expect(page.getByTestId("fountain-assembly")).toHaveAttribute(
    "data-placement-count",
    "2",
  );

  const [registered] = await Promise.all([
    page.waitForResponse((response) =>
      response.url().endsWith("/work-register"),
    ),
    page.getByTestId("fountain-register").tap(),
  ]);
  expect(registered.ok()).toBe(true);
  const created: ClassroomWorkDetail = await registered.json();
  const stored = await readWork(page, token, created.workId);
  expect(stored.placements[0].faces?.top).toMatchObject({
    color: "#2233aa",
    strokes: [{ color: "#efb055" }],
  });
  expect(stored.placements[0].size?.height).toBe(first.size.height + 1);
  expect(stored.canEdit).toBe(true);

  await button(page, "내 작품 보기").tap();
  const hallCanvas = page.locator('canvas[data-mode="hall"]');
  await expect(hallCanvas).toHaveAttribute("data-state", "ready");
  const hallBox = (await hallCanvas.boundingBox())!;
  const center = {
    x: hallBox.x + hallBox.width / 2,
    y: hallBox.y + hallBox.height / 2,
  };
  const before = await hallCanvas.screenshot();
  await drag(page, center, { x: center.x + 75, y: center.y + 30 });
  expect((await hallCanvas.screenshot()).equals(before)).toBe(false);
  const initialPixels = await countModelPixels(page, hallCanvas);
  await button(page, "+ 확대").tap();
  await expect
    .poll(() => countModelPixels(page, hallCanvas))
    .toBeGreaterThan(initialPixels * 1.08);
  const largerPixels = await countModelPixels(page, hallCanvas);
  await button(page, "− 축소").tap();
  await expect
    .poll(() => countModelPixels(page, hallCanvas))
    .toBeLessThan(largerPixels * 0.95);
  const header = page.locator(".fountain-hall__toolbar");
  const centers = await header.locator(":scope > *").evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return box.y + box.height / 2;
    }),
  );
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(4);

  await button(page, "내 작품 수정").tap();
  await expect(title(page)).toHaveValue(created.title);
  await expect(page.getByTestId("fountain-assembly")).toHaveAttribute(
    "data-placement-count",
    "2",
  );
  await title(page).fill("분수대 수정 작품");
  const [updated] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/work-update")),
    button(page, "수정 저장").tap(),
  ]);
  expect(updated.ok()).toBe(true);
  expect((await updated.json()).workId).toBe(created.workId);
  await expect(
    page.getByRole("heading", { name: "작품을 수정했어요!" }),
  ).toBeVisible();

  await button(page, "내 작품 보기").tap();
  await button(page, "새 작품 만들기").tap();
  await expect(title(page)).toHaveValue("");
  await putBox(page, new Vector3(6, -0.5, 6));
  await expect(page.getByTestId("fountain-assembly")).toHaveAttribute(
    "data-placement-count",
    "1",
  );
  await title(page).fill("분수대 둘째 작품");
  await page.getByTestId("fountain-register").tap();
  await button(page, "내 작품 보기").tap();
  await expect(page.getByTestId("fountain-work-title")).toHaveText(
    "분수대 둘째 작품",
  );
  await page.getByTestId("fountain-prev-work").tap();
  await expect(page.getByTestId("fountain-work-title")).toHaveText(
    "분수대 수정 작품",
  );
  const list = await page.request.post("/api/classroom/work-list", {
    data: { token },
  });
  const response: ClassroomWorkListResponse = await list.json();
  expect(response.works.map(({ title }) => title)).toEqual([
    "분수대 수정 작품",
    "분수대 둘째 작품",
  ]);
  await page.getByTestId("fountain-next-work").tap();
  await deleteGalleryWork(page, "분수대 둘째 작품");
  await expect(page.getByTestId("fountain-work-title")).toHaveText(
    "분수대 수정 작품",
  );
  await button(page, "닫기").tap();
  await page.setViewportSize(window);
  return created.workId;
}
