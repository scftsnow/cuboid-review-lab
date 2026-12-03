import { expect, type Locator, type Page } from "@playwright/test";
import { walkFountain, type VillagePose } from "./villageFountainWalk";

export async function deleteGalleryWork(page: Page, title: string) {
  const panel = page.getByTestId("fountain-readonly-scene");
  const deletion = panel.getByRole("button", { name: `작품 삭제 ${title}` });
  await expect(deletion).toBeVisible();
  const [viewer, button] = await Promise.all([
    panel.boundingBox(),
    deletion.boundingBox(),
  ]);
  if (!viewer || !button)
    throw new Error("작품 삭제 버튼 위치를 확인하지 못했어요.");
  expect(viewer.x + viewer.width - button.x - button.width).toBeLessThan(24);
  expect(viewer.y + viewer.height - button.y - button.height).toBeLessThan(24);
  page.once("dialog", (confirmation) => confirmation.accept());
  const [response] = await Promise.all([
    page.waitForResponse((candidate) =>
      candidate.url().endsWith("/api/classroom/work-delete"),
    ),
    deletion.tap(),
  ]);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ deleted: true });
}

async function openClassroomGallery(page: Page, pose: VillagePose) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await walkFountain(page, cdp, pose, "작품 전시장 열기");
  } finally {
    await cdp.detach();
  }
  await page
    .getByRole("button", { name: "작품 전시장 열기", exact: true })
    .tap();
}

export async function expectCompactStudentCard(card: Locator) {
  await expect(card.getByRole("progressbar")).toHaveCount(0);
  const row = card.locator(".teacher-student-row");
  const items = row.locator(":scope > *");
  await expect(items).toHaveCount(4);
  await expect(items.nth(1)).toHaveText(/공방 \d\/5/);
  await expect(items.nth(2)).toHaveText("세부 단계 보기");
  await expect(items.nth(3)).toHaveText("강퇴");
  const centers = await items.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left, y: rect.top + rect.height / 2 };
    }),
  );
  const positions = centers.map(({ x }) => x);
  const heights = centers.map(({ y }) => y);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2);
}

export async function expectGalleryWorkIds(
  page: Page,
  token: string,
  expected: string[],
) {
  const response = await page.request.post("/api/classroom/work-list", {
    data: { token },
  });
  expect(response.ok()).toBe(true);
  const { works } = (await response.json()) as { works: { workId: string }[] };
  expect(works.map(({ workId }) => workId)).toEqual(expected);
}

export async function deleteWorkFromTeacherGallery(
  page: Page,
  pose: VillagePose,
  remove: string,
  keep: string,
) {
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "닫기", exact: true })
    .tap();
  await openClassroomGallery(page, pose);
  await deleteGalleryWork(page, remove);
  await expect(page.getByTestId("fountain-work-title")).toHaveText(keep);
  await page
    .getByTestId("fountain-hall")
    .getByRole("button", { name: "닫기", exact: true })
    .tap();
}
