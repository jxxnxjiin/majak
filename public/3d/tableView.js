/** layout.js 가 정한 자리에 맞춰 3D 패를 만들고, 옮기고, 지운다 */
import * as THREE from 'three';
import { createTile, createTileBatch } from './tiles.js';
import { D } from './layout.js';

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
export function createTableView(scene, { onDiscard, onLand, onDraw, onMeld, theme, quality }) {
  const drawTiles = createTileBatch(scene, theme, quality);
  const tiles = new Map(); // key → { mesh, spot, tween }

  function move(tile, pose, { seconds, arc, discarded, delay = 0 }) {
    tile.tween = { pose, seconds, arc, discarded, time: -delay, p0: tile.mesh.position.clone(), q0: tile.mesh.quaternion.clone() };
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
    sync(placements, { snap = false, deal = false } = {}) {
      const dealt = [0, 0, 0, 0];
      const keys = new Set(placements.map((p) => p.key));
      const gone = [];
      for (const [key, tile] of tiles) if (!keys.has(key)) { tiles.delete(key); gone.push(tile); }

      for (const p of placements) {
        const pose = worldPose(p);
        let tile = tiles.get(p.key);
        const isNew = !tile;
        const from = isNew && !snap && !deal ? origin(p, gone) : null;
        if (isNew) {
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
        if (snap || deal) {
          tile.tween = null;
          place(tile.mesh, pose);
          if (!snap && p.zone === 'hand') {
            const i = dealt[p.rel]++;
            const delay = (Math.floor(i / 4) * 4 + p.rel) * 0.04 + (i % 4) * 0.009;
            place(tile.mesh, worldPose({ ...p, x: p.x * 0.8, y: D / 2, z: 2.28, pose: 'down' }));
            move(tile, pose, { seconds: 0.28, arc: 0.64, delay });
          }
          continue;
        }
        if (!moved) continue;
        const discarded = p.zone === 'river' && (isNew || old.zone !== 'river');
        const travels = isNew || old.zone !== p.zone;
        const drawn = p.zone === 'hand' && from?.spot.zone === 'wall';
        const focus = discarded && p.riichi;
        if (discarded) move(tile, pose, { seconds: focus ? 0.56 : 0.43, arc: focus ? 1 : 0.7, discarded });
        else if (drawn) move(tile, pose, { seconds: 0.48 });
        else move(tile, pose, { seconds: travels ? 0.38 : 0.16, arc: travels ? 0.7 : 0 });
        if (discarded) onDiscard?.(p.rel, pose.p, p.riichi, tile.tween.seconds * .8);
        if (travels && p.zone === 'meld' && p.side) onMeld?.(p.rel, pose.p, tile.tween.seconds);
        if (drawn) {
          // 반대편 패산까지 팔이 늘어나지 않도록 자기 앞에서 받아 든다.
          tile.tween.pickup = worldPose({ ...p, x: 1.15, y: 0.72, z: 2.55 }).p;
          onDraw?.(p.rel, tile.tween.pickup, tile.tween.seconds * .44);
        }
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
        if (t.time < 0) continue;
        const f = Math.min(1, t.time / t.seconds);
        const travel = t.discarded ? Math.min(1, f / 0.8) : f;
        const e = travel * travel * (3 - 2 * travel);
        const lift = Math.sin(e * Math.PI);
        const { mesh } = tile;
        mesh.quaternion.slerpQuaternions(t.q0, t.pose.q, e);
        if (t.pickup) {
          const reaching = f < 0.44;
          const u = reaching ? f / 0.44 : (f - 0.44) / 0.56;
          mesh.position.lerpVectors(reaching ? t.p0 : t.pickup, reaching ? t.pickup : t.pose.p, u * (2 - u));
          mesh.position.y += Math.sin(u * Math.PI) * (reaching ? 0.55 : 0.25);
          mesh.rotateZ(0.32 * lift);
        } else {
          mesh.position.lerpVectors(t.p0, t.pose.p, e);
          mesh.position.y += lift * t.arc;
        }
        if (t.discarded && f >= 0.8) {
          if (!t.landed) onLand?.(tile.spot, t.pose.p);
          t.landed = true;
          mesh.position.y += 0.047 * Math.sin((f - 0.8) * 5 * Math.PI);
        }
        if (f === 1) tile.tween = null;
      }
      if (moving) drawTiles(tiles.values());
    },
    /** 클릭 판정에 쓸 내 손패 */
    myHand: () => [...tiles.values()].filter((t) => t.spot.zone === 'hand' && t.spot.rel === 0 && !(t.tween?.time < 0)),
  };
}
