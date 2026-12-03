import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const repository = "scftsnow/cuboid-review-lab";
const latestRelease =
  "https://api.github.com/repos/" + repository + "/releases/latest";
const maxInstallerBytes = 512 * 1024 * 1024;
const downloadHosts = new Set([
  "github.com",
  "release-assets.githubusercontent.com",
  "objects.githubusercontent.com",
]);

type UpdateFetch = (url: string, init?: RequestInit) => Promise<Response>;
type ReleaseAsset = {
  name?: unknown;
  state?: unknown;
  digest?: unknown;
  size?: unknown;
  browser_download_url?: unknown;
};
type ReleaseInfo = {
  tag_name?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: ReleaseAsset[];
};
export type TeacherUpdate = {
  version: string;
  url: string;
  sha256: string;
  size: number;
};

function versionParts(value: string) {
  if (!/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(value))
    return null;
  return value.split(".").map(Number);
}

function isNewer(version: string, installed: string) {
  const latest = versionParts(version);
  const current = versionParts(installed);
  if (!latest || !current) return false;
  const firstChange = latest.findIndex(
    (part, index) => part !== current[index],
  );
  return firstChange !== -1 && latest[firstChange] > current[firstChange];
}

export async function findTeacherUpdate(
  installed: string,
  fetcher: UpdateFetch = fetch,
): Promise<TeacherUpdate | null> {
  const response = await fetcher(latestRelease, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Boxcraft-Teacher",
    },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("TEACHER_UPDATE_FEED_UNAVAILABLE");
  const release = (await response.json()) as ReleaseInfo;
  const tag = release?.tag_name;
  if (
    release?.draft !== false ||
    release.prerelease !== false ||
    typeof tag !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(tag)
  )
    return null;
  const candidates = (
    Array.isArray(release.assets) ? release.assets : []
  ).flatMap((asset) => {
    if (typeof asset?.name !== "string") return [];
    const version = /^Boxcraft-Teacher-Setup-(\d+\.\d+\.\d+)-x64\.exe$/.exec(
      asset.name,
    )?.[1];
    return version && isNewer(version, installed)
      ? [{ asset, version, name: asset.name }]
      : [];
  });
  if (!candidates.length) return null;
  const { asset, version, name } = candidates[0];
  const url =
    "https://github.com/" +
    repository +
    "/releases/download/" +
    tag +
    "/" +
    name;
  if (
    candidates.length !== 1 ||
    asset.state !== "uploaded" ||
    asset.browser_download_url !== url ||
    typeof asset.digest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    typeof asset.size !== "number" ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > maxInstallerBytes
  )
    throw new Error("TEACHER_UPDATE_ASSET_UNVERIFIABLE");
  return { version, url, sha256: asset.digest.slice(7), size: asset.size };
}

async function installerResponse(
  url: string,
  fetcher: UpdateFetch,
  signal: AbortSignal,
) {
  for (let hops = 0; hops < 4; hops++) {
    const target = new URL(url);
    if (
      target.protocol !== "https:" ||
      !downloadHosts.has(target.host) ||
      target.username ||
      target.password ||
      target.hash
    )
      throw new Error("TEACHER_UPDATE_REDIRECT_REJECTED");
    const result = await fetcher(target.href, { redirect: "manual", signal });
    if (result.status === 200 && result.body) return result.body;
    const next = result.headers.get("location");
    await result.body?.cancel().catch(() => {});
    if (![301, 302, 303, 307, 308].includes(result.status) || !next) break;
    url = new URL(next, target).href;
  }
  throw new Error("TEACHER_UPDATE_DOWNLOAD_FAILED");
}

async function* readChunks(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  try {
    for (;;) {
      const value = await reader.read();
      if (value.done) return;
      yield value.value;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function downloadTeacherUpdate(
  update: TeacherUpdate,
  fetcher: UpdateFetch = fetch,
) {
  const directory = await mkdtemp(join(tmpdir(), "boxcraft-update-"));
  const installer = join(directory, "Boxcraft-Teacher-Setup.exe");
  const signal = AbortSignal.timeout(300_000);
  try {
    const body = await installerResponse(update.url, fetcher, signal);
    let size = 0;
    const hash = createHash("sha256");
    const verify = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > update.size) {
          done(new Error("TEACHER_UPDATE_SIZE_MISMATCH"));
          return;
        }
        hash.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(
      Readable.from(readChunks(body)),
      verify,
      createWriteStream(installer, { flags: "wx", mode: 0o600 }),
      { signal },
    );
    if (size !== update.size || hash.digest("hex") !== update.sha256)
      throw new Error("TEACHER_UPDATE_DIGEST_MISMATCH");
    return {
      path: installer,
      discard: () => rm(directory, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
