import * as THREE from 'three';
import { D } from './layout.js';

/** 여러 명이 동시에 론해도 각자 손패에서 빛이 퍼진다. */
export function createEffects(scene) {
  const light = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending };
  const gem = new THREE.OctahedronGeometry(1);
  const ripple = new THREE.RingGeometry(0.94, 1, 64);
  const seats = [0, 1, 2, 3].map((rel) => {
    const ring = new THREE.Mesh(ripple, new THREE.MeshBasicMaterial({ ...light, color: 0xffc763 }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    const sparks = new THREE.InstancedMesh(gem, new THREE.MeshBasicMaterial(light), 96);
    sparks.rotation.y = rel * Math.PI / 2;
    sparks.frustumCulled = false;
    sparks.visible = false;
    scene.add(ring, sparks);
    return { ring, sparks };
  });
  const shape = new THREE.Object3D();
  function spark(mesh, i, x, y, z, size, stretch) {
    shape.position.set(x, y, z);
    shape.scale.set(size, size * stretch, size);
    shape.updateMatrix();
    mesh.setMatrixAt(i, shape.matrix);
  }

  function riichi({ ring, sparks, spot }, t) {
    ring.scale.setScalar(0.24 + 0.52 * (1 - (1 - t) ** 3));
    ring.material.opacity = 0.85 * (1 - t) ** 3;
    // 앞쪽 불꽃부터 천점봉에 닿고 양옆으로 흩어진다.
    for (let i = 0; i < sparks.count; i++) {
      const p = Math.max(0, t - i * 0.012);
      const travel = Math.min(1, p * 2);
      const spread = Math.max(0, p - 0.5);
      const x = spot.x * (1 - travel) + Math.sin(i * 2.4) * (0.035 + spread * 1.8);
      const y = THREE.MathUtils.lerp(ring.position.y, 0.11, travel) + 0.23 * Math.sin(Math.PI * travel) + spread * (i % 5) * 0.14;
      const z = THREE.MathUtils.lerp(spot.z, 0.86, travel) + spread * Math.cos(i * 2.4) * 0.36;
      spark(sparks, i, x, y, z, 0.038 * (1 - t) * Math.min(1, p * 12), 1.6);
    }
  }

  function burst({ ring, sparks, tsumo, yakuman }, t) {
    const wave = yakuman ? (t * 2) % 1 : t;
    ring.scale.setScalar(0.2 + (yakuman ? 2.7 : 1.65) * (1 - (1 - wave) ** 3));
    ring.material.opacity = (1 - wave) ** 2;
    for (let i = 0; i < sparks.count; i++) {
      const a = i * 2.4;
      if (yakuman && i >= 40) {
        const p = Math.max(0, t - (i % 9) * 0.033);
        const radius = 2.3 * (1 - (1 - p) ** 4);
        const y = 0.34 + p * (5 + i % 4) - 5.5 * p * p;
        shape.rotation.set(p * 4, a, a + p * 6);
        spark(sparks, i, Math.sin(a) * radius, y, 3.45 - Math.abs(Math.cos(a)) * radius,
          0.046 * Math.min(1, p * 10) * (1 - t), 2.6);
        continue;
      }
      const p = Math.max(0, t - (i % 7) * 0.03);
      const reach = (1 - (1 - p) ** 3) * (0.6 + 0.1 * (i % 6));
      const x = (tsumo ? 1.9 : 0.6 + reach) * Math.sin(a);
      const y = 0.32 + reach * (tsumo ? 1.25 : 0.6) + 0.15 * Math.cos(a);
      const z = 3.45 - reach * (tsumo ? 0.38 : 1.25);
      spark(sparks, i, x, y, z, 0.035 * Math.min(1, p * 12) * (1 - t), tsumo ? 2.3 : 4);
    }
  }

  return {
    land(spot, point) {
      const seat = seats[spot.rel];
      const { ring } = seat;
      ring.material.color.set(0xffc763);
      ring.position.copy(point);
      ring.position.y += D / 2 + 0.012;
      ring.visible = true;
      Object.assign(seat, { spot, elapsed: 0, duration: 0.56 });
      seat.sparks.material.color.set(0xffba45);
      seat.sparks.count = 20;
      seat.sparks.visible = true;
    },
    win(rel, tsumo, yakuman) {
      const seat = seats[rel];
      seat.ring.position.set(0, D + 0.04, 3.45).applyQuaternion(seat.sparks.quaternion);
      seat.ring.visible = true;
      Object.assign(seat, { spot: null, tsumo, yakuman, elapsed: 0, duration: yakuman ? 1.5 : tsumo ? 1.1 : 0.78 });
      seat.sparks.material.color.set(yakuman ? 0xffde76 : tsumo ? 0x85efff : 0xff7345);
      seat.ring.material.color.copy(seat.sparks.material.color);
      seat.sparks.count = yakuman ? 96 : 40;
      seat.sparks.visible = true;
    },
    reset() {
      for (const { ring, sparks } of seats) ring.visible = sparks.visible = false;
    },
    update(dt) {
      for (const seat of seats) {
        const { sparks, spot } = seat;
        if (!sparks.visible) continue;
        seat.elapsed += dt;
        const t = seat.elapsed / seat.duration;
        if (t >= 1) {
          sparks.visible = false;
          seat.ring.visible = false;
          continue;
        }
        shape.rotation.set(spot || seat.tsumo ? 0 : -1.12, 0, 0);
        if (spot) riichi(seat, t);
        else burst(seat, t);
        sparks.instanceMatrix.needsUpdate = true;
        sparks.material.opacity = Math.min(1, (1 - t) * 2);
      }
    },
  };
}
