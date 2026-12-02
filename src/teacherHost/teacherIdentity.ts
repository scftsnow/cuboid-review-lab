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

function protectionError(
  cause: string,
  code: string,
): Error & { code: string } {
  return Object.assign(
    new Error("Teacher identity storage protection failed", { cause }),
    { code },
  );
}

function identityError(code: string): Error & { code: string } {
  return Object.assign(new Error("Stored teacher identity is invalid"), {
    code,
  });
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
    throw identityError("ERR_TEACHER_IDENTITY_FORMAT_INVALID");
  }

  const jwk = createPublicKey(privateKey).export({ format: "jwk" });
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) {
    throw identityError("ERR_TEACHER_IDENTITY_FORMAT_INVALID");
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
  const info = await lstat(path).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      throw error;
    throw identityError("ERR_TEACHER_IDENTITY_READ_FAILED");
  });
  if (!info.isFile() || info.isSymbolicLink())
    throw identityError("ERR_TEACHER_IDENTITY_READ_FAILED");
  await protectPath(path, false);
  const stored: unknown = await readFile(path, "utf8")
    .then(JSON.parse)
    .catch(() => {
      throw identityError("ERR_TEACHER_IDENTITY_READ_FAILED");
    });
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
    throw identityError("ERR_TEACHER_IDENTITY_FORMAT_INVALID");
  try {
    return identityFrom(stored.privateKeyPem);
  } catch {
    throw identityError("ERR_TEACHER_IDENTITY_FORMAT_INVALID");
  }
}

async function protectPath(path: string, directory: boolean): Promise<void> {
  if (process.platform !== "win32") {
    await chmod(path, directory ? 0o700 : 0o600);
    return;
  }

  const directoryFlag = directory ? "true" : "false";
  const command = [
    "$ErrorActionPreference='Stop'",
    "Import-Module -Name (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop",
    "$currentSid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User",
    "if($null -eq $currentSid){throw 'Current Windows identity has no SID'}",
    "$expectedInheritance=if($env:BOXCRAFT_IDENTITY_ACL_DIRECTORY -eq 'true'){[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit}else{[System.Security.AccessControl.InheritanceFlags]::None}",
    "$acl=Get-Acl -LiteralPath $env:BOXCRAFT_IDENTITY_ACL_TARGET",
    "$rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]));$valid=$acl.AreAccessRulesProtected -and $rules.Count -eq 1",
    "if($valid){$rule=$rules[0];$valid=$rule.IdentityReference.Value -eq $currentSid.Value -and $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $rule.FileSystemRights -eq [System.Security.AccessControl.FileSystemRights]::FullControl -and -not $rule.IsInherited -and $rule.InheritanceFlags -eq $expectedInheritance -and $rule.PropagationFlags -eq [System.Security.AccessControl.PropagationFlags]::None}",
    "if($valid){Write-Output 'ACL_PROTECTED';exit 0}",
    `Add-Type -TypeDefinition @'\n${ACL_NATIVE_SOURCE}\n'@`,
    "[TeacherIdentityAcl]::Apply($env:BOXCRAFT_IDENTITY_ACL_TARGET,$currentSid.Value,($env:BOXCRAFT_IDENTITY_ACL_DIRECTORY -eq 'true'))",
    "$acl=Get-Acl -LiteralPath $env:BOXCRAFT_IDENTITY_ACL_TARGET",
    "$rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))",
    "if(-not $acl.AreAccessRulesProtected -or $rules.Count -ne 1){throw 'DACL is not protected or has unexpected rules'}",
    "$rule=$rules[0]",
    "if($rule.IdentityReference.Value -ne $currentSid.Value -or $rule.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow -or $rule.FileSystemRights -ne [System.Security.AccessControl.FileSystemRights]::FullControl -or $rule.IsInherited -or $rule.InheritanceFlags -ne $expectedInheritance -or $rule.PropagationFlags -ne [System.Security.AccessControl.PropagationFlags]::None){throw 'DACL access rule does not match protected owner-only permissions'}",
    "Write-Output 'ACL_PROTECTED'",
  ].join("\n");
  let result: { stdout: string };
  try {
    result = await execFileAsync(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
      {
        windowsHide: true,
        timeout: 30000,
        env: {
          ...process.env,
          BOXCRAFT_IDENTITY_ACL_TARGET: path,
          BOXCRAFT_IDENTITY_ACL_DIRECTORY: directoryFlag,
        },
      },
    );
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    const timedOut =
      code === "ETIMEDOUT" ||
      (typeof error === "object" &&
        error !== null &&
        "killed" in error &&
        error.killed === true);
    throw protectionError(
      timedOut ? "acl_operation_timeout" : "acl_write_failed",
      timedOut
        ? "ERR_TEACHER_IDENTITY_PROTECTION_TIMEOUT"
        : "ERR_TEACHER_IDENTITY_PROTECTION_FAILED",
    );
  }
  if (result.stdout.trim() !== "ACL_PROTECTED")
    throw protectionError(
      "acl_readback_mismatch",
      "ERR_TEACHER_IDENTITY_PROTECTION_READBACK_FAILED",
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
  try {
    await protectPath(path, false);
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return identityFrom(privateKey);
}
