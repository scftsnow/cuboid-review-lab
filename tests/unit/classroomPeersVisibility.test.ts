import { Group, Scene, Sprite } from "three";
import { expect, test, vi } from "vitest";
import type {
  ClassroomPeer,
  ClassroomSession,
} from "../../src/classroom/classroomContract";
import { openClassroomPresence } from "../../src/classroom/classroomPresenceClient";
import { createClassroomPeers } from "../../src/village/classroomPeers";
import { loadAvatar } from "../../src/village/villageAvatar";
import { createVillageNameTag } from "../../src/village/villageNameTag";

vi.mock("../../src/classroom/classroomPresenceClient", () => ({
  getActiveStudentConnection: vi.fn(() => null),
  openClassroomPresence: vi.fn(),
}));
vi.mock("../../src/village/villageAvatar", () => ({ loadAvatar: vi.fn() }));
vi.mock("../../src/village/villageNameTag", () => ({
  createVillageNameTag: vi.fn(),
}));

test("study view hides other characters, including late arrivals, and restores them on leaving", async () => {
  const close = vi.fn();
  const sendPose = vi.fn();
  let receive!: (peers: ClassroomPeer[]) => void;
  vi.mocked(openClassroomPresence).mockImplementation(({ onPeers }) => {
    receive = onPeers;
    return { sendPose, close };
  });
  vi.mocked(createVillageNameTag).mockImplementation(
    () =>
      ({ label: new Sprite(), dispose: vi.fn() }) as ReturnType<
        typeof createVillageNameTag
      >,
  );
  const avatar = () => ({
    root: new Group(),
    headY: 1,
    dispose: vi.fn(),
    animate: vi.fn(),
  });
  const first = avatar();
  const second = avatar();
  vi.mocked(loadAvatar)
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(second);
  const player = avatar();
  const session: ClassroomSession = {
    id: "student",
    token: "fixture-token",
    className: "학급",
    spawnIndex: 0,
    role: "student",
    profile: { name: "나", avatarId: "hero" },
  };
  const classmates = createClassroomPeers(session, player, {
    village: new Scene(),
    workshop: new Scene(),
  });
  const peer: ClassroomPeer = {
    id: "a",
    name: "친구",
    avatarId: "hero",
    area: "workshop",
    x: 1,
    z: 2,
    yaw: 0,
  };
  try {
    classmates.tick(1, "workshop", true);
    receive([peer]);
    await Promise.resolve();
    expect(first.root.visible).toBe(true);
    classmates.tick(1, "workshop", false);
    expect(first.root.visible).toBe(false);
    receive([peer, { ...peer, id: "b" }]);
    await Promise.resolve();
    expect(second.root.visible).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(sendPose).toHaveBeenLastCalledWith(
      expect.objectContaining({ area: "workshop" }),
    );
    classmates.tick(1, "workshop", true);
    expect(first.root.visible).toBe(true);
    expect(second.root.visible).toBe(true);
  } finally {
    classmates.dispose();
  }
});
