import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";
import {
  downloadTeacherUpdate,
  findTeacherUpdate,
} from "../../src/teacherHost/teacherUpdateFeed";

const bytes = "official fixture bytes";
const sha256 = createHash("sha256").update(bytes).digest("hex");
const url =
  "https://github.com/scftsnow/cuboid-review-lab/releases/download/boxcraft-v0.1.2/Boxcraft-Teacher-Setup-0.1.2-x64.exe";
const feed = {
  tag_name: "boxcraft-v0.1.2",
  draft: false,
  prerelease: false,
  assets: [
    {
      name: "Boxcraft-Teacher-Setup-0.1.2-x64.exe",
      state: "uploaded",
      digest: "sha256:" + sha256,
      browser_download_url: url,
      size: bytes.length,
    },
  ],
};
const update = { version: "0.1.2", url, sha256, size: bytes.length };
const manifest = (body: object) =>
  vi.fn<typeof fetch>().mockResolvedValue(Response.json(body));

it("offers only a newer published Boxcraft release and requires its GitHub digest", async () => {
  expect(await findTeacherUpdate("0.1.1", manifest(feed))).toEqual(update);
  expect(await findTeacherUpdate("0.1.2", manifest(feed))).toBeNull();
  const datedTag = "boxcraft-2026-12-03.2";
  const datedUrl = url.replace(feed.tag_name, datedTag);
  const dated = {
    ...feed,
    tag_name: datedTag,
    assets: [{ ...feed.assets[0], browser_download_url: datedUrl }],
  };
  expect(await findTeacherUpdate("0.1.1", manifest(dated))).toEqual({
    ...update,
    url: datedUrl,
  });
  expect(
    await findTeacherUpdate("0.1.1", manifest({ ...feed, prerelease: true })),
  ).toBeNull();
  const foreign = {
    ...feed.assets[0],
    browser_download_url: "https://example.com/setup.exe",
  };
  await expect(
    findTeacherUpdate("0.1.1", manifest({ ...feed, assets: [foreign] })),
  ).rejects.toThrow("ASSET_UNVERIFIABLE");
});

it("writes verified GitHub release bytes and rejects a different hash or host", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.redirect("https://release-assets.githubusercontent.com/test"),
    )
    .mockResolvedValueOnce(new Response(bytes));
  const installer = await downloadTeacherUpdate(update, fetcher);
  try {
    expect(await readFile(installer.path, "utf8")).toBe(bytes);
  } finally {
    await installer.discard();
  }
  await expect(
    downloadTeacherUpdate(
      { ...update, sha256: "0".repeat(64) },
      vi.fn<typeof fetch>().mockResolvedValue(new Response(bytes)),
    ),
  ).rejects.toThrow("DIGEST_MISMATCH");
  await expect(
    downloadTeacherUpdate(
      update,
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.redirect("https://example.com/setup.exe")),
    ),
  ).rejects.toThrow("REDIRECT_REJECTED");
});
