import * as THREE from 'three';
import { SEAT_COUNT, allSeatIds } from '../domain/seats';
import { seatAvatarPosition, seatDeskPosition } from './room';

export type AvatarSpec = { seatId: string; color: string; isMe: boolean };

const LEAF_GREEN = 0x7f946f;
const LEAF_GREEN_LIGHT = 0x94a982;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export type AvatarsHandle = {
  setAvatars(specs: AvatarSpec[]): void;
  setMySeat(seatId: string | null, lampColor: string): void;
  setPlant(stage: number, hasFlower: boolean, animate: boolean): void;
  /** 화분 성장 애니메이션 진행. 움직였으면 true */
  update(dtSec: number): boolean;
  dispose(): void;
};

export function createAvatars(scene: THREE.Scene): AvatarsHandle {
  const seatOrder = allSeatIds();
  const seatIndex = new Map(seatOrder.map((id, i) => [id, i]));

  // --- 아바타 (몸통·머리 인스턴싱) ---
  const bodyGeo = new THREE.CapsuleGeometry(0.22, 0.34, 6, 14);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const body = new THREE.InstancedMesh(bodyGeo, bodyMat, SEAT_COUNT);
  const headGeo = new THREE.SphereGeometry(0.195, 16, 12);
  const headMat = new THREE.MeshLambertMaterial({ color: 0xe9cfae });
  const head = new THREE.InstancedMesh(headGeo, headMat, SEAT_COUNT);

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  for (let i = 0; i < SEAT_COUNT; i += 1) {
    body.setMatrixAt(i, hidden);
    head.setMatrixAt(i, hidden);
    body.setColorAt(i, colorTmp.set('#8b9d83'));
  }
  body.instanceMatrix.needsUpdate = true;
  head.instanceMatrix.needsUpdate = true;
  body.frustumCulled = false;
  head.frustumCulled = false;
  scene.add(body, head);

  // 내 자리 표시 링
  const ringGeo = new THREE.RingGeometry(0.42, 0.52, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: 0xc08e3a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  ring.visible = false;
  scene.add(ring);

  // --- 내 책상 위 소품 (램프·화분) ---
  const items = new THREE.Group();
  items.visible = false;
  items.scale.setScalar(1.3);
  scene.add(items);

  // 램프
  const lamp = new THREE.Group();
  lamp.position.set(0.3, 0, -0.02);
  const lampBaseMat = new THREE.MeshLambertMaterial({ color: 0x55603f });
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.03, 16), lampBaseMat);
  lampBase.position.y = 0.015;
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.36, 8), lampBaseMat);
  lampPole.position.y = 0.2;
  const shadeMat = new THREE.MeshLambertMaterial({
    color: 0x4f5a3a,
    emissive: new THREE.Color('#fbbf24'),
    emissiveIntensity: 0.85,
  });
  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.17, 16, 1, true), shadeMat);
  lampShade.position.set(0.065, 0.43, 0);
  lampShade.rotation.z = -0.32;
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), bulbMat);
  bulb.position.set(0.1, 0.385, 0);
  lamp.add(lampBase, lampPole, lampShade, bulb);
  items.add(lamp);

  // 화분
  const plant = new THREE.Group();
  plant.position.set(-0.34, 0, 0.02);
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.062, 0.14, 14),
    new THREE.MeshLambertMaterial({ color: 0xc66b3d }),
  );
  pot.position.y = 0.07;
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.074, 0.074, 0.014, 14),
    new THREE.MeshLambertMaterial({ color: 0x4c3b2c }),
  );
  soil.position.y = 0.142;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.016, 0.44, 8),
    new THREE.MeshLambertMaterial({ color: 0x606c38 }),
  );
  stem.position.y = 0.36;
  plant.add(pot, soil, stem);

  const leafGeo = new THREE.SphereGeometry(1, 10, 8);
  const leafGroups: THREE.Group[] = [];
  const leafAnim = [1, 1, 1, 1, 1];
  for (let i = 0; i < 5; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const group = new THREE.Group();
    group.position.set(0, 0.2 + i * 0.07, 0);
    group.rotation.z = side * 0.72;
    const leafMat = new THREE.MeshLambertMaterial({
      color: i % 2 === 0 ? LEAF_GREEN : LEAF_GREEN_LIGHT,
    });
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(side * 0.085, 0.02, 0);
    leaf.scale.set(0.07, 0.145, 0.028);
    group.add(leaf);
    group.visible = false;
    plant.add(group);
    leafGroups.push(group);
  }

  const flower = new THREE.Group();
  flower.position.set(0, 0.6, 0);
  const petalMat = new THREE.MeshLambertMaterial({ color: 0xf1cf8f });
  const petalGeo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, petalMat);
    petal.position.set(Math.cos(angle) * 0.07, Math.sin(angle) * 0.07, 0);
    petal.scale.set(0.042, 0.075, 0.022);
    petal.rotation.z = angle - Math.PI / 2;
    flower.add(petal);
  }
  const flowerCenter = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xc08e3a }),
  );
  flowerCenter.position.z = 0.012;
  flower.add(flowerCenter);
  flower.visible = false;
  plant.add(flower);
  items.add(plant);

  let flowerAnim = 1;
  let animating = false;

  const handle: AvatarsHandle = {
    setAvatars(specs) {
      for (let i = 0; i < SEAT_COUNT; i += 1) {
        body.setMatrixAt(i, hidden);
        head.setMatrixAt(i, hidden);
      }
      for (const spec of specs) {
        const index = seatIndex.get(spec.seatId);
        if (index === undefined) continue;
        const pos = seatAvatarPosition(spec.seatId);
        const scale = spec.isMe ? 1 : 0.94;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(scale, scale, scale);
        dummy.position.set(pos.x, 0.95, pos.z);
        dummy.updateMatrix();
        body.setMatrixAt(index, dummy.matrix);
        dummy.position.set(pos.x, 1.43, pos.z);
        dummy.updateMatrix();
        head.setMatrixAt(index, dummy.matrix);
        body.setColorAt(index, colorTmp.set(spec.color));
      }
      body.instanceMatrix.needsUpdate = true;
      head.instanceMatrix.needsUpdate = true;
      if (body.instanceColor) body.instanceColor.needsUpdate = true;
    },

    setMySeat(seatId, lampColor) {
      if (!seatId) {
        items.visible = false;
        ring.visible = false;
        return;
      }
      const desk = seatDeskPosition(seatId);
      items.position.set(desk.x, 0.78, desk.z);
      items.visible = true;
      const avatar = seatAvatarPosition(seatId);
      ring.position.set(avatar.x, 0.026, avatar.z);
      ring.visible = true;
      shadeMat.emissive.set(lampColor);
      bulbMat.color.set(lampColor);
    },

    setPlant(stage, hasFlower, animate) {
      const clamped = Math.min(5, Math.max(0, Math.floor(stage)));
      for (let i = 0; i < 5; i += 1) {
        const group = leafGroups[i];
        if (!group) continue;
        const visible = i < clamped;
        const wasVisible = group.visible;
        if (visible && !wasVisible) leafAnim[i] = animate ? 0 : 1;
        if (!visible) leafAnim[i] = 0;
        if (!animate) leafAnim[i] = 1;
        group.visible = visible;
        group.scale.setScalar(visible ? easeOutCubic(leafAnim[i] ?? 1) : 1);
      }
      const wasFlower = flower.visible;
      if (hasFlower && !wasFlower) flowerAnim = animate ? 0 : 1;
      if (!hasFlower) flowerAnim = animate ? 0 : 1;
      if (!animate) flowerAnim = 1;
      flower.visible = hasFlower;
      flower.scale.setScalar(hasFlower ? easeOutCubic(flowerAnim) : 1);
      animating = true;
    },

    update(dtSec) {
      if (!animating) return false;
      let active = false;
      for (let i = 0; i < 5; i += 1) {
        const group = leafGroups[i];
        if (!group || !group.visible) continue;
        const current = leafAnim[i] ?? 1;
        if (current < 1) {
          leafAnim[i] = Math.min(1, current + dtSec * 3);
          group.scale.setScalar(easeOutCubic(leafAnim[i] ?? 1));
          active = true;
        }
      }
      if (flower.visible && flowerAnim < 1) {
        flowerAnim = Math.min(1, flowerAnim + dtSec * 2.4);
        flower.scale.setScalar(easeOutCubic(flowerAnim));
        active = true;
      }
      animating = active;
      return active;
    },

    dispose() {
      bodyGeo.dispose();
      headGeo.dispose();
      bodyMat.dispose();
      headMat.dispose();
      ringGeo.dispose();
      leafGeo.dispose();
      petalGeo.dispose();
      items.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.dispose();
        }
      });
      if (ring.material instanceof THREE.Material) ring.material.dispose();
    },
  };

  return handle;
}
