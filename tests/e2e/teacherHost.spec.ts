import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  parseInviteEnvelope,
  parseInviteQrUrl,
} from "../../src/classroom/classroomInviteContract";
import { createClassroomAdmission } from "../../src/classroom/server/classroomAdmission";
import { openClassroomStore } from "../../src/classroom/server/classroomStore";
import { readTeacherHostConfig } from "../../src/teacherHost/teacherHostConfig.js";
import { loadTeacherIdentity } from "../../src/teacherHost/teacherIdentity.js";
import { startTeacherHostFixture } from "./teacherHostFixture";

function identityAcl(path: string) {
  const output = execFileSync("icacls.exe", [path], {
    encoding: "utf8",
    windowsHide: true,
  });
  return output
    .split(/\r?\n/)
    .filter((line) => /:\([^)]*\)/.test(line))
    .map((line) => line.slice(line.indexOf(":") + 1).trim());
}

function inviteFromUrl(studentUrl: string) {
  const { envelope } = parseInviteQrUrl(studentUrl);
  return parseInviteEnvelope({
    payload: envelope.payload,
    signature: envelope.signature,
  }).invite;
}

test.describe("교사 PC 설치 학급", () => {
  test.skip(({ browserName }) => browserName !== "chromium");

  test("두 설치의 신원은 분리되고 같은 프로필 재시작 뒤 유지된다", async () => {
    const hosts = await startTeacherHostFixture();
    try {
      expect(hosts.a.readState().state).toBe("ready");
      expect(hosts.b.readState().state).toBe("ready");
      const configFor = (profilePath: string) =>
        readTeacherHostConfig({
          userDataDir: profilePath,
          resourcesPath: resolve(profilePath, ".."),
        });
      const aConfig = configFor(hosts.a.profilePath);
      const bConfig = configFor(hosts.b.profilePath);
      expect(aConfig.identityDir).toBe(join(hosts.a.profilePath, "identity"));
      expect(bConfig.identityDir).toBe(join(hosts.b.profilePath, "identity"));
      const aIdentity = await loadTeacherIdentity(aConfig.identityDir);
      const bIdentity = await loadTeacherIdentity(bConfig.identityDir);
      expect(aIdentity.installationId).not.toBe(bIdentity.installationId);

      const currentUser = execFileSync(
        "whoami.exe",
        ["/user", "/fo", "csv", "/nh"],
        {
          encoding: "utf8",
          windowsHide: true,
        },
      ).match(/^"([^"]+)"/)?.[1];
      expect(currentUser).toBeTruthy();
      for (const identityDir of [aConfig.identityDir, bConfig.identityDir]) {
        for (const path of [
          identityDir,
          join(identityDir, "teacher-identity-v1.json"),
        ]) {
          const entries = identityAcl(path);
          expect(entries).toHaveLength(1);
          expect(entries[0].toLocaleLowerCase()).toContain(
            `${currentUser?.toLocaleLowerCase()}:`,
          );
          expect(entries[0]).not.toMatch(
            /Everyone|Authenticated Users|BUILTIN\\Users/i,
          );
        }
      }

      await hosts.a.close();
      const restarted = await hosts.a.reopen();
      try {
        expect(restarted.readState().state).toBe("ready");
        expect(
          (await loadTeacherIdentity(aConfig.identityDir)).installationId,
        ).toBe(aIdentity.installationId);
        expect(
          (await loadTeacherIdentity(bConfig.identityDir)).installationId,
        ).toBe(bIdentity.installationId);
      } finally {
        await restarted.close();
      }
      expect(hosts.b.readState().state).toBe("ready");
    } finally {
      await hosts.close();
    }
  });

  test("재시작 새 QR은 기존 학생 이어하기", async ({ page }) => {
    const hosts = await startTeacherHostFixture();
    try {
      const className = "이어하기";
      const seedTeacher = (profilePath: string, generation: number) => {
        const config = readTeacherHostConfig({
          userDataDir: profilePath,
          resourcesPath: resolve(profilePath, ".."),
        });
        const store = openClassroomStore(config.dbPath);
        try {
          return createClassroomAdmission(
            store,
            () => Date.now() + generation,
          ).create({
            className,
            name: "담임",
            avatarId: "hero",
          });
        } finally {
          store.close();
        }
      };
      const teacherA = seedTeacher(hosts.a.profilePath, 1);
      const teacherB = seedTeacher(hosts.b.profilePath, 2);
      const issueInvite = async (teacherUrl: string, token: string) => {
        const response = await fetch(
          new URL("/api/classroom/share", teacherUrl),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          },
        );
        expect(response.ok).toBeTruthy();
        return (await response.json()) as {
          state: string;
          studentUrl: string;
          qrDataUrl: string;
        };
      };
      const inviteA = await issueInvite(hosts.a.teacherUrl, teacherA.token);
      const inviteB = await issueInvite(hosts.b.teacherUrl, teacherB.token);
      expect(inviteA.state).toBe("ready");
      expect(inviteB.state).toBe("ready");
      expect(inviteA.qrDataUrl).toMatch(/^data:image\/png;base64,/);
      const signedA = inviteFromUrl(inviteA.studentUrl);
      const signedB = inviteFromUrl(inviteB.studentUrl);
      expect(signedA.classroomId).not.toBe(signedB.classroomId);
      expect(signedA.installationId).not.toBe(signedB.installationId);
      expect(signedA.expiresAt).toBeGreaterThan(Date.now());

      const studentPorts = new Map<string, number>();
      for (const host of [hosts.a, hosts.b]) {
        const config = JSON.parse(
          await readFile(join(host.profilePath, "launch.json"), "utf8"),
        ) as { studentPort: number };
        studentPorts.set(host.instanceId, config.studentPort);
      }
      const studentOrigins = new Map<string, number>([
        [signedA.origin, studentPorts.get(signedA.installationId)!],
        [signedB.origin, studentPorts.get(signedB.installationId)!],
      ]);
      const admissions: Array<{ path: string; memberId: string }> = [];
      await page.context().route("**/*", async (route) => {
        const requested = new URL(route.request().url());
        if (requested.origin === "https://scftsnow.github.io") {
          const localPath = requested.pathname.replace(
            /^\/cuboid-review-lab(?=\/|$)/,
            "",
          );
          const response = await route.fetch({
            url: new URL(
              `${localPath}${requested.search}`,
              "http://127.0.0.1:4173",
            ).href,
          });
          return route.fulfill({ response });
        }
        const port = studentOrigins.get(requested.origin);
        if (!port) return route.continue();
        const response = await route.fetch({
          url: new URL(
            `${requested.pathname}${requested.search}`,
            `http://127.0.0.1:${port}`,
          ).href,
          headers: {
            ...route.request().headers(),
            origin: "https://scftsnow.github.io",
          },
        });
        if (
          response.ok() &&
          ["/api/classroom/join", "/api/classroom/resume"].includes(
            requested.pathname,
          )
        ) {
          const session = (await response.json()) as { id: string };
          admissions.push({ path: requested.pathname, memberId: session.id });
        }
        await route.fulfill({ response });
      });

      await page.goto(inviteA.studentUrl);
      await expect(page.getByLabel("이름")).toBeVisible();
      await page.getByLabel("이름").fill("학생A");
      await page.getByRole("button", { name: "입장", exact: true }).click();
      await expect(page.locator('[role="alert"], [role="status"]')).toHaveText(
        `${className} 학급 초대를 확인했어요.`,
      );
      expect(admissions).toHaveLength(1);
      expect(admissions[0].path).toBe("/api/classroom/join");
      const originalMemberId = admissions[0].memberId;

      await hosts.a.close();
      const restarted = await hosts.a.reopen();
      try {
        const nextInvite = await issueInvite(
          restarted.teacherUrl,
          teacherA.token,
        );
        const next = inviteFromUrl(nextInvite.studentUrl);
        expect(next.classroomId).toBe(signedA.classroomId);
        expect(next.installationId).toBe(signedA.installationId);
        expect(next.runId).not.toBe(signedA.runId);
        expect(nextInvite.studentUrl).not.toBe(inviteA.studentUrl);
        studentOrigins.set(next.origin, studentPorts.get(next.installationId)!);
        expect(hosts.b.readState().state).toBe("ready");
        expect(
          (await issueInvite(hosts.b.teacherUrl, teacherB.token)).state,
        ).toBe("ready");
        const resumePage = await page.context().newPage();
        await resumePage.goto(nextInvite.studentUrl);
        await expect(
          resumePage.getByRole("button", { name: "이어하기" }),
        ).toBeVisible();
        await resumePage.getByRole("button", { name: "이어하기" }).click();
        await expect.poll(() => admissions.length).toBe(2);
        expect(admissions[1]).toEqual({
          path: "/api/classroom/resume",
          memberId: originalMemberId,
        });
        await resumePage.close();
      } finally {
        await restarted.close();
      }
    } finally {
      await hosts.close();
    }
  });
});
