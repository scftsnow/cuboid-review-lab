import { createServer } from "node:http";
import { expect, test } from "vitest";
import { createClassroomDirectory } from "../../src/classroom/server/classroomDirectory";
import { createClassroomRoutes } from "../../src/classroom/server/classroomRoutes";
import { joinAfterClearingWorkshops } from "../fixtures/allWorkshopsCompleted";

test("public gallery deletion accepts the student owner but excludes teacher tokens", async () => {
  const directory = createClassroomDirectory(":memory:");
  const origin = "https://scftsnow.github.io";
  const route = createClassroomRoutes({
    directory,
    mode: "public",
    allowedOrigin: origin,
  });
  const server = createServer((request, response) =>
    route(request, response, () => response.end()),
  );
  try {
    const room = { className: "갤러리", avatarId: "hero" };
    const teacher = directory.create({ ...room, name: "교사" });
    const owner = joinAfterClearingWorkshops(directory, {
      ...room,
      name: "주인",
    });
    const visitor = directory.join({ ...room, name: "방문" });
    const work = directory.registerClassroomWork({
      token: owner.token,
      title: "저장한 작품",
      parts: [{ id: "part", dimensions: { width: 1, height: 1, depth: 1 } }],
      placements: [
        {
          id: "placed",
          partId: "part",
          position: { x: 0, y: 0, z: 0 },
          rotation: 0,
        },
      ],
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Test listener missing");
    const remove = (token: string) =>
      fetch(`http://127.0.0.1:${address.port}/api/classroom/work-delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ token, workId: work.workId }),
      });
    expect((await remove(teacher.token)).status).toBe(403);
    expect((await remove(visitor.token)).status).toBe(404);
    expect(await (await remove(owner.token)).json()).toEqual({ deleted: true });
    expect(
      directory.listClassroomWorks({ token: teacher.token }).works,
    ).toEqual([]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    directory.close();
  }
});
