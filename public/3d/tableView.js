/** layout.js 가 정한 자리에 맞춰 3D 패를 만들고, 옮기고, 지운다 */
import * as THREE from 'three';
import { createTile, createTileBatch } from './tiles.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const TILT = { stand: 0, lean: -0.4, up: -Math.PI / 2, down: Math.PI / 2 };
const axis = (v, a) => new THREE.Quaternion().setFromAxisAngle(v, a);

function worldPose(p) {
  const turn = axis(Y, p.rel * Math.PI / 2);
  return {
    p: new THREE.Vector3(p.x, p.y, p.z).applyQuaternion(turn),
    q: turn.multiply(axis(Y, p.side ? Math.PI / 2 : 0)).multiply(axis(X, TILT[p.pose])),
  };
}

const place = (mesh, pose) => { mesh.position.copy(pose.p); mesh.quaternion.copy(pose.q); };

/** onDiscard(rel, 위치): 강으로 패가 날아가기 시작할 때 */
export function createTableView(scene, { onDiscard, onLand }) {
  const drawTiles = createTileBatch(scene);
  const tiles = new Map(); // key → { mesh, spot, tween }

  function move(tile, pose, { seconds, arc, discarded }) {
    tile.tween = { pose, seconds, arc, discarded, time: 0, p0: tile.mesh.position.clone(), q0: tile.mesh.quaternion.clone() };
  }

  /** 새로 나타난 패가 어디서 출발할지: 남의 버림패/부로는 그 사람 손에서, 나머지는 패산에서 */
  function origin(p, gone) {
    if (p.zone === 'wall') return null;
    if (p.rel !== 0 && p.id !== null) {
      const inHand = [...tiles.values()].filter((t) => t.spot.zone === 'hand' && t.spot.rel === p.rel && t.spot.id === null);
      // 손에서 꺼내 버린 패(쯔모기리 아님)는 아무 데서나 나온 것처럼 보이게
      if (p.zone === 'river' && !p.tsumogiri && inHand.length) return inHand[p.id % inHand.length];
      return gone.find((t) => t.spot.zone === 'hand' && t.spot.rel === p.rel && !t.used)
        ?? inHand[0];
    }
    return gone.find((t) => t.spot.zone === 'wall' && !t.used);
  }

  return {
    tiles,
    sync(placements, { snap = false } = {}) {
      const keys = new Set(placements.map((p) => p.key));
      const gone = [];
      for (const [key, tile] of tiles) if (!keys.has(key)) { tiles.delete(key); gone.push(tile); }

      for (const p of placements) {
        const pose = worldPose(p);
        let tile = tiles.get(p.key);
        const isNew = !tile;
        if (isNew) {
          const from = snap ? null : origin(p, gone);
          tile = { mesh: createTile(), spot: p, tween: null };
          if (from) {
            if (gone.includes(from)) from.used = true;
            place(tile.mesh, { p: from.mesh.position, q: from.mesh.quaternion });
          } else place(tile.mesh, pose);
          tiles.set(p.key, tile);
        }
        const old = tile.spot;
        const moved = isNew || ['x', 'y', 'z', 'pose', 'side', 'zone', 'rel'].some((k) => old[k] !== p[k]);
        tile.spot = p;
        if (snap) { tile.tween = null; place(tile.mesh, pose); continue; }
        if (!moved) continue;
        const discarded = p.zone === 'river' && (isNew || old.zone !== 'river');
        const travels = isNew || old.zone !== p.zone;
        move(tile, pose, { seconds: travels ? 0.38 : 0.16, arc: travels ? 0.7 : 0, discarded });
        if (discarded) onDiscard(p.rel, pose.p);
      }
      drawTiles(tiles.values());
    },
    update(dt) {
      let moving = false;
      for (const tile of tiles.values()) {
        const t = tile.tween;
        if (!t) continue;
        moving = true;
        t.time += dt;
        const f = Math.min(1, t.time / t.seconds), e = 1 - (1 - f) ** 3;
        tile.mesh.position.lerpVectors(t.p0, t.pose.p, e);
        tile.mesh.position.y += Math.sin(e * Math.PI) * t.arc;
        tile.mesh.quaternion.slerpQuaternions(t.q0, t.pose.q, e);
        if (f === 1) {
          tile.tween = null;
          if (t.discarded) onLand?.(tile.spot, t.pose.p);
        }
      }
      if (moving) drawTiles(tiles.values());
    },
    /** 클릭 판정에 쓸 내 손패 */
    myHand: () => [...tiles.values()].filter((t) => t.spot.zone === 'hand' && t.spot.rel === 0),
  };
}
