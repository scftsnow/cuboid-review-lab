import type { Object3D, Scene } from "three";
import { syncClassroom } from "../classroom/classroomClient";
import type {
  ClassroomArea,
  ClassroomPeer,
  ClassroomSession,
} from "../classroom/classroomContract";
import { loadAvatar } from "./villageAvatar";
import { createVillageNameTag } from "./villageNameTag";

type Avatar = Awaited<ReturnType<typeof loadAvatar>>;
type NameTag = ReturnType<typeof createVillageNameTag>;
type Peer = { pose: ClassroomPeer; avatar?: Avatar; tag?: NameTag };
const SYNC_EVERY = 0.15;

export function createClassroomPeers(
  session: ClassroomSession,
  localAvatar: { root: Object3D; headY: number },
  worlds: Record<ClassroomArea, Scene>,
) {
  const player = localAvatar.root;
  const ownTag = createVillageNameTag(session.profile.name, localAvatar.headY);
  ownTag.label.visible = false;
  player.add(ownTag.label);
  const peers = new Map<string, Peer>();
  const connection = new AbortController();
  let elapsed = SYNC_EVERY;
  let pending = false;
  let peersVisible = true;

  function drop(peer: Peer) {
    peer.tag?.dispose();
    peer.avatar?.root.removeFromParent();
    peer.avatar?.dispose();
  }

  function setPeerVisible(peer: Peer, visible: boolean) {
    if (peer.avatar) peer.avatar.root.visible = visible;
    if (peer.tag) peer.tag.label.visible = visible;
  }

  function update(snapshot: readonly ClassroomPeer[]) {
    const joined = new Set(snapshot.map((peer) => peer.id));
    for (const [id, peer] of peers) {
      if (joined.has(id)) continue;
      drop(peer);
      peers.delete(id);
    }
    for (const pose of snapshot) {
      const existing = peers.get(pose.id);
      if (existing) {
        existing.pose = pose;
        continue;
      }
      const peer: Peer = { pose };
      peers.set(pose.id, peer);
      void loadAvatar(pose.avatarId)
        .then((avatar) => {
          if (peers.get(pose.id) !== peer) {
            avatar.dispose();
            return;
          }
          peer.avatar = avatar;
          peer.tag = createVillageNameTag(pose.name, avatar.headY);
          avatar.root.add(peer.tag.label);
          placePeer(peer);
          setPeerVisible(peer, peersVisible);
        })
        .catch(() =>
          console.error("CLASSROOM_AVATAR_LOAD_FAILED", pose.avatarId),
        );
    }
  }

  function placePeer({ avatar, pose }: Peer) {
    if (!avatar) return;
    const world = worlds[pose.area];
    if (avatar.root.parent === world) return;
    avatar.root.position.set(pose.x, 0, pose.z);
    avatar.root.rotation.y = pose.yaw;
    world.add(avatar.root);
  }

  function animatePeer(peer: Peer, dt: number) {
    const { avatar, pose } = peer;
    if (!avatar) return;
    placePeer(peer);
    const { position, rotation } = avatar.root;
    const dx = pose.x - position.x;
    const dz = pose.z - position.z;
    const blend = 1 - Math.exp(-dt * 14);
    position.x += dx * blend;
    position.z += dz * blend;
    const turn = pose.yaw - rotation.y;
    rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
    avatar.animate(Math.hypot(dx, dz) > 0.1, dt);
  }

  function tick(dt: number, area: ClassroomArea | null) {
    peersVisible = area !== null;
    ownTag.label.visible = peersVisible;
    for (const peer of peers.values()) setPeerVisible(peer, peersVisible);
    if (area === null) return;
    for (const peer of peers.values()) animatePeer(peer, dt);
    elapsed += dt;
    if (elapsed < SYNC_EVERY || pending) return;

    elapsed = 0;
    pending = true;
    const { x, z } = player.position;
    const yaw = Math.atan2(
      Math.sin(player.rotation.y),
      Math.cos(player.rotation.y),
    );
    void syncClassroom(session.token, { area, x, z, yaw }, connection.signal)
      .then(({ peers: snapshot }) => update(snapshot))
      .catch(() => {
        if (!connection.signal.aborted) update([]);
      })
      .finally(() => {
        pending = false;
      });
  }

  function dispose() {
    connection.abort();
    for (const peer of peers.values()) drop(peer);
    peers.clear();
    ownTag.dispose();
  }

  return { tick, dispose };
}
