import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { execFile } from "node:child_process";
import { chmod, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import {
  installationIdBytes,
  type Key,
} from "../classroom/classroomInviteContract.js";

const IDENTITY_FILE = "teacher-identity-v1.json";
const execFileAsync = promisify(execFile);
const ACL_NATIVE_SOURCE = [
  "using System;",
  "using System.ComponentModel;",
  "using System.Runtime.InteropServices;",
  "public static class TeacherIdentityAcl {",
  '  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool ConvertStringSecurityDescriptorToSecurityDescriptor(string value, uint revision, out IntPtr descriptor, out uint size);',
  '  [DllImport("advapi32.dll")] static extern bool GetSecurityDescriptorDacl(IntPtr descriptor, out bool present, out IntPtr dacl, out bool defaulted);',
  '  [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] static extern uint SetNamedSecurityInfo(string path, int type, uint information, IntPtr owner, IntPtr group, IntPtr dacl, IntPtr sacl);',
  '  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr value);',
  "  public static void Apply(string path, string sid, bool directory) {",
  '    string sddl = directory ? "D:P(A;OICI;FA;;;" + sid + ")" : "D:P(A;;FA;;;" + sid + ")";',
  "    IntPtr descriptor; uint size;",
  "    if (!ConvertStringSecurityDescriptorToSecurityDescriptor(sddl, 1, out descriptor, out size)) throw new Win32Exception(Marshal.GetLastWin32Error());",
  "    try {",
  "      bool present, defaulted; IntPtr dacl;",
  '      if (!GetSecurityDescriptorDacl(descriptor, out present, out dacl, out defaulted) || !present) throw new InvalidOperationException("Owner-only DACL is missing");',
  "      uint error = SetNamedSecurityInfo(path, 1, 0x80000004, IntPtr.Zero, IntPtr.Zero, dacl, IntPtr.Zero);",
  "      if (error != 0) throw new Win32Exception((int)error);",
  "    } finally { LocalFree(descriptor); }",
  "  }",
  "}",
].join("\n");

type StoredIdentity = { version: 1; privateKeyPem: string };
type Identity = {
  installationId: string;
  publicKey: Key;
  sign(bytes: Uint8Array): Promise<Uint8Array>;
};

function protectionError(cause: string): Error & { code: string } {
  return Object.assign(
    new Error("Teacher identity storage protection failed", { cause }),
    { code: "TEACHER_IDENTITY_PROTECTION_FAILED" },
  );
}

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

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(
      "whoami.exe",
      ["/user", "/fo", "csv", "/nh"],
      { windowsHide: true, timeout: 10000 },
    ));
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    throw protectionError(
      code === "ETIMEDOUT" ? "sid_lookup_timeout" : "sid_lookup_failed",
    );
  }
  const sid = stdout.match(/\bS-1-5-(?:\d+-)*\d+\b/)?.[0];
  if (!sid) throw protectionError("sid_lookup_failed");
  const directoryFlag = directory ? "true" : "false";
  const command = [
    "$ErrorActionPreference='Stop'",
    `Add-Type -TypeDefinition @'\n${ACL_NATIVE_SOURCE}\n'@`,
    "Import-Module -Name (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop",
    "[TeacherIdentityAcl]::Apply($env:BOXCRAFT_IDENTITY_ACL_TARGET,$env:BOXCRAFT_IDENTITY_ACL_SID,($env:BOXCRAFT_IDENTITY_ACL_DIRECTORY -eq 'true'))",
    "$acl=Get-Acl -LiteralPath $env:BOXCRAFT_IDENTITY_ACL_TARGET",
    "if(-not $acl.AreAccessRulesProtected){throw 'DACL is not protected'}",
    "$expectedInheritance=if($env:BOXCRAFT_IDENTITY_ACL_DIRECTORY -eq 'true'){[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit}else{[System.Security.AccessControl.InheritanceFlags]::None}",
    "$rules=@($acl.Access)",
    "if($rules.Count -ne 1){throw 'DACL does not contain exactly one access rule'}",
    "$rule=$rules[0]",
    "if($rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -ne $env:BOXCRAFT_IDENTITY_ACL_SID -or $rule.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow -or $rule.FileSystemRights -ne [System.Security.AccessControl.FileSystemRights]::FullControl -or $rule.IsInherited -or $rule.InheritanceFlags -ne $expectedInheritance -or $rule.PropagationFlags -ne [System.Security.AccessControl.PropagationFlags]::None){throw 'DACL access rule does not match protected owner-only permissions'}",
    "Write-Output 'ACL_PROTECTED'",
  ].join("\n");
  let result: { stdout: string };
  try {
    result = await execFileAsync(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
      {
        windowsHide: true,
        timeout: 10000,
        env: {
          ...process.env,
          BOXCRAFT_IDENTITY_ACL_TARGET: path,
          BOXCRAFT_IDENTITY_ACL_SID: sid,
          BOXCRAFT_IDENTITY_ACL_DIRECTORY: directoryFlag,
        },
      },
    );
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    throw protectionError(
      code === "ETIMEDOUT"
        ? "acl_operation_timeout"
        : "acl_write_or_readback_failed",
    );
  }
  if (result.stdout.trim() !== "ACL_PROTECTED")
    throw protectionError("acl_readback_mismatch");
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
  try {
    await protectPath(path, false);
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return identityFrom(privateKey);
}
