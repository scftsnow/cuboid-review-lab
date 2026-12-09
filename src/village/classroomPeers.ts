import type { Object3D, Scene } from "three";
import {
  getActiveStudentConnection,
  openClassroomPresence,
} from "../classroom/classroomPresenceClient";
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
const LOCAL_SYNC_EVERY = 0.15;
const REMOTE_SYNC_EVERY = 1;

function syncEvery() {
  return getActiveStudentConnection() ? REMOTE_SYNC_EVERY : LOCAL_SYNC_EVERY;
}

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
  let presence: ReturnType<typeof openClassroomPresence> | null = null;
  let currentArea: ClassroomArea | null = null;
  let elapsed = 0;
  let peersVisible = true;
  let disposed = false;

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
    if (disposed) return;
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

  function tick(
    dt: number,
    area: ClassroomArea | null,
    showOtherCharacters: boolean,
  ) {
    peersVisible = area !== null && showOtherCharacters;
    ownTag.label.visible = area !== null;
    for (const peer of peers.values()) setPeerVisible(peer, peersVisible);
    if (area === null) {
      presence?.close();
      presence = null;
      currentArea = null;
      elapsed = 0;
      update([]);
      return;
    }
    for (const peer of peers.values()) animatePeer(peer, dt);
    if (!presence) {
      presence = openClassroomPresence({ session, onPeers: update });
      elapsed = 0;
    }
    elapsed += dt;
    if (elapsed < syncEvery() && currentArea === area) return;

    elapsed = 0;
    currentArea = area;
    const { x, z } = player.position;
    const yaw = Math.atan2(
      Math.sin(player.rotation.y),
      Math.cos(player.rotation.y),
    );
    presence.sendPose({ area, x, z, yaw });
  }

  function dispose() {
    disposed = true;
    presence?.close();
    presence = null;
    for (const peer of peers.values()) drop(peer);
    peers.clear();
    ownTag.dispose();
  }

  return { tick, dispose };
}
