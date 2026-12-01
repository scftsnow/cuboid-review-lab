import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { execFile } from "node:child_process";
import { chmod, lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import {
  installationIdBytes,
  type Key,
} from "../classroom/classroomInviteContract.js";

const IDENTITY_FILE = "teacher-identity-v1.json";
const execFileAsync = promisify(execFile);

type StoredIdentity = { version: 1; privateKeyPem: string };
type Identity = {
  installationId: string;
  publicKey: Key;
  sign(bytes: Uint8Array): Promise<Uint8Array>;
};

function publicKeyFor(privateKeyPem: string): {
  privateKey: ReturnType<typeof createPrivateKey>;
  publicKey: Key;
} {
  const privateKey = createPrivateKey(privateKeyPem);
  if (
    privateKey.asymmetricKeyType !== "ec" ||
    privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1"
  ) {
    throw new Error("Stored teacher identity is not a P-256 key");
  }

  const jwk = createPublicKey(privateKey).export({ format: "jwk" });
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) {
    throw new Error("Stored teacher identity has an invalid public key");
  }
  return {
    privateKey,
    publicKey: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y },
  };
}

function identityFrom(privateKeyPem: string): Identity {
  const { privateKey, publicKey } = publicKeyFor(privateKeyPem);
  const installationId = createHash("sha256")
    .update(installationIdBytes(publicKey))
    .digest("base64url");
  return {
    installationId,
    publicKey,
    async sign(bytes) {
      if (!(bytes instanceof Uint8Array))
        throw new TypeError("Identity signing requires bytes");
      return sign("sha256", bytes, {
        key: privateKey,
        dsaEncoding: "ieee-p1363",
      });
    },
  };
}

async function readIdentity(path: string): Promise<Identity> {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink())
    throw new Error("Stored teacher identity is not a regular file");
  await protectPath(path, false);
  let stored: unknown;
  try {
    stored = JSON.parse(await readFile(path, "utf8"));
  } catch {
    throw new Error("Stored teacher identity cannot be read");
  }
  if (
    typeof stored !== "object" ||
    stored === null ||
    Array.isArray(stored) ||
    Object.keys(stored).length !== 2 ||
    !("version" in stored) ||
    !("privateKeyPem" in stored) ||
    stored.version !== 1 ||
    typeof stored.privateKeyPem !== "string"
  )
    throw new Error("Stored teacher identity has an invalid format");
  return identityFrom(stored.privateKeyPem);
}

async function protectPath(path: string, directory: boolean): Promise<void> {
  if (process.platform !== "win32") {
    await chmod(path, directory ? 0o700 : 0o600);
    return;
  }

  const { stdout } = await execFileAsync(
    "whoami.exe",
    ["/user", "/fo", "csv", "/nh"],
    { windowsHide: true },
  );
  const sid = stdout.match(/\bS-1-5-(?:\d+-)*\d+\b/)?.[0];
  if (!sid) throw new Error("Cannot identify teacher identity owner");
  const permission = directory ? "(OI)(CI)F" : "F";
  await execFileAsync(
    "icacls.exe",
    [path, "/inheritance:r", "/grant:r", `*${sid}:${permission}`],
    { windowsHide: true },
  );
}

export async function loadTeacherIdentity(
  identityDir: string,
): Promise<Identity> {
  if (!isAbsolute(identityDir))
    throw new Error("Teacher identity directory must be absolute");
  await mkdir(identityDir, { recursive: true, mode: 0o700 });
  const dirInfo = await lstat(identityDir);
  if (!dirInfo.isDirectory() || dirInfo.isSymbolicLink())
    throw new Error("Teacher identity directory is not a regular directory");
  await protectPath(identityDir, true);
  const path = join(identityDir, IDENTITY_FILE);
  try {
    return await readIdentity(path);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !("code" in error) ||
      error.code !== "ENOENT"
    )
      throw error;
  }

  const { privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const stored: StoredIdentity = { version: 1, privateKeyPem: privateKey };
  try {
    await writeFile(path, JSON.stringify(stored), {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST")
      return readIdentity(path);
    throw error;
  }
  await protectPath(path, false);
  return identityFrom(privateKey);
}
