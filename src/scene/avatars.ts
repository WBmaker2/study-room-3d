import * as THREE from 'three';
import { SEAT_COUNT, allSeatIds } from '../domain/seats';
import { seatAvatarPosition, seatDeskPosition } from './room';

export type AvatarSpec = { seatId: string; color: string; isMe: boolean; accessory: number };

const LEAF_GREEN = 0x7f946f;
const LEAF_GREEN_LIGHT = 0x94a982;
const BOOK_COLORS = [0xc66b3d, 0x606c38, 0xc08e3a, 0x8b9d83, 0x9a6a4a, 0x4f6b73];
const CHEER_DURATION = 1.0;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export type AvatarsHandle = {
  setAvatars(specs: AvatarSpec[]): void;
  setMySeat(seatId: string | null, lampColor: string): void;
  setPlant(stage: number, hasFlower: boolean, fruits: number, animate: boolean): void;
  setBooks(count: number): void;
  /** 완료 축하: 아바타들이 짧게 한 번 둥실 뛴다 */
  startCheer(): void;
  /** 애니메이션 진행. 움직였으면 true */
  update(dtSec: number): boolean;
  dispose(): void;
};

type AvatarBase = {
  index: number;
  x: number;
  z: number;
  scale: number;
  accessory: number;
  color: THREE.Color;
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

  // 액세서리 1: 머리 묶음(작은 상투) / 2: 헤드폰(머리띠 + 양쪽 컵)
  const bunGeo = new THREE.SphereGeometry(0.095, 12, 10);
  const bunMat = new THREE.MeshLambertMaterial({ color: 0x3f3226 });
  const bun = new THREE.InstancedMesh(bunGeo, bunMat, SEAT_COUNT);
  const bandGeo = new THREE.TorusGeometry(0.225, 0.028, 8, 22, Math.PI);
  const phoneMat = new THREE.MeshLambertMaterial({ color: 0x35373d });
  const band = new THREE.InstancedMesh(bandGeo, phoneMat, SEAT_COUNT);
  const cupGeo = new THREE.SphereGeometry(0.072, 10, 8);
  const cups = new THREE.InstancedMesh(cupGeo, phoneMat, SEAT_COUNT * 2);

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  for (let i = 0; i < SEAT_COUNT; i += 1) {
    body.setMatrixAt(i, hidden);
    head.setMatrixAt(i, hidden);
    bun.setMatrixAt(i, hidden);
    band.setMatrixAt(i, hidden);
    body.setColorAt(i, colorTmp.set('#8b9d83'));
  }
  for (let i = 0; i < SEAT_COUNT * 2; i += 1) cups.setMatrixAt(i, hidden);
  for (const mesh of [body, head, bun, band, cups]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // 내 자리 표시 링
  const ringGeo = new THREE.RingGeometry(0.42, 0.52, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xc08e3a,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.visible = false;
  scene.add(ring);

  // --- 내 책상 위 소품 (램프·화분·책) ---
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

  // 꽃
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

  // 열매 (최대 3개)
  const fruitGeo = new THREE.SphereGeometry(0.05, 10, 8);
  const fruitMat = new THREE.MeshLambertMaterial({ color: 0xc8553a });
  const fruitPositions: Array<[number, number, number]> = [
    [0.085, 0.36, 0.03],
    [-0.08, 0.44, 0.03],
    [0.02, 0.51, 0.04],
  ];
  const fruitGroups: THREE.Group[] = [];
  const fruitAnim = [1, 1, 1];
  for (let i = 0; i < 3; i += 1) {
    const pos = fruitPositions[i] ?? [0, 0.4, 0];
    const group = new THREE.Group();
    group.position.set(pos[0], pos[1], pos[2]);
    const fruit = new THREE.Mesh(fruitGeo, fruitMat);
    fruit.scale.set(1, 1.05, 1);
    group.add(fruit);
    group.visible = false;
    plant.add(group);
    fruitGroups.push(group);
  }
  items.add(plant);

  // 책 더미 (완료 블록 수, 최대 8권)
  const books = new THREE.Group();
  books.position.set(0.02, 0, 0.17);
  const bookMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i += 1) {
    const bookMat = new THREE.MeshLambertMaterial({ color: BOOK_COLORS[i % BOOK_COLORS.length] ?? 0xc66b3d });
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.034, 0.17), bookMat);
    book.position.set(i % 2 === 0 ? 0.012 : -0.012, 0.022 + i * 0.038, 0);
    book.rotation.y = i % 2 === 0 ? 0.09 : -0.07;
    book.visible = false;
    books.add(book);
    bookMeshes.push(book);
  }
  items.add(books);

  let flowerAnim = 1;
  let flowerVisible = false;
  let plantDirty = false;
  let cheerLeft = 0;
  let avatarBase: AvatarBase[] = [];

  function applyAvatarMatrices(offsetY: number): void {
    for (let i = 0; i < SEAT_COUNT; i += 1) {
      body.setMatrixAt(i, hidden);
      head.setMatrixAt(i, hidden);
      bun.setMatrixAt(i, hidden);
      band.setMatrixAt(i, hidden);
      cups.setMatrixAt(i * 2, hidden);
      cups.setMatrixAt(i * 2 + 1, hidden);
    }
    for (const a of avatarBase) {
      const s = a.scale;
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s, s, s);
      dummy.position.set(a.x, 0.95 + offsetY, a.z);
      dummy.updateMatrix();
      body.setMatrixAt(a.index, dummy.matrix);
      dummy.position.set(a.x, 1.43 + offsetY, a.z);
      dummy.updateMatrix();
      head.setMatrixAt(a.index, dummy.matrix);

      if (a.accessory === 1) {
        dummy.position.set(a.x, 1.65 + offsetY, a.z - 0.04);
        dummy.updateMatrix();
        bun.setMatrixAt(a.index, dummy.matrix);
      } else if (a.accessory === 2) {
        dummy.position.set(a.x, 1.43 + offsetY, a.z);
        dummy.updateMatrix();
        band.setMatrixAt(a.index, dummy.matrix);
        dummy.position.set(a.x - 0.225, 1.43 + offsetY, a.z);
        dummy.updateMatrix();
        cups.setMatrixAt(a.index * 2, dummy.matrix);
        dummy.position.set(a.x + 0.225, 1.43 + offsetY, a.z);
        dummy.updateMatrix();
        cups.setMatrixAt(a.index * 2 + 1, dummy.matrix);
      }
    }
    for (const mesh of [body, head, bun, band, cups]) mesh.instanceMatrix.needsUpdate = true;
  }

  const handle: AvatarsHandle = {
    setAvatars(specs) {
      avatarBase = [];
      for (const spec of specs) {
        const index = seatIndex.get(spec.seatId);
        if (index === undefined) continue;
        const pos = seatAvatarPosition(spec.seatId);
        avatarBase.push({
          index,
          x: pos.x,
          z: pos.z,
          scale: spec.isMe ? 1 : 0.94,
          accessory: spec.accessory,
          color: colorTmp.set(spec.color).clone(),
        });
      }
      for (let i = 0; i < SEAT_COUNT; i += 1) body.setColorAt(i, colorTmp.set('#8b9d83'));
      for (const a of avatarBase) body.setColorAt(a.index, a.color);
      if (body.instanceColor) body.instanceColor.needsUpdate = true;
      applyAvatarMatrices(0);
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

    setPlant(stage, hasFlower, fruits, animate) {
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
      if (hasFlower && !flowerVisible) flowerAnim = animate ? 0 : 1;
      if (!hasFlower) flowerAnim = animate ? 0 : 1;
      if (!animate) flowerAnim = 1;
      flowerVisible = hasFlower;
      flower.visible = hasFlower;
      flower.scale.setScalar(hasFlower ? easeOutCubic(flowerAnim) : 1);

      const fCount = Math.min(3, Math.max(0, Math.floor(fruits)));
      for (let i = 0; i < 3; i += 1) {
        const group = fruitGroups[i];
        if (!group) continue;
        const visible = i < fCount;
        const wasVisible = group.visible;
        if (visible && !wasVisible) fruitAnim[i] = animate ? 0 : 1;
        if (!visible) fruitAnim[i] = 0;
        if (!animate) fruitAnim[i] = 1;
        group.visible = visible;
        group.scale.setScalar(visible ? easeOutCubic(fruitAnim[i] ?? 1) : 1);
      }
      plantDirty = true;
    },

    setBooks(count) {
      const n = Math.min(bookMeshes.length, Math.max(0, Math.floor(count)));
      bookMeshes.forEach((book, i) => {
        book.visible = i < n;
      });
      plantDirty = true;
    },

    startCheer() {
      cheerLeft = CHEER_DURATION;
    },

    update(dtSec) {
      let active = false;
      if (plantDirty) {
        for (let i = 0; i < 5; i += 1) {
          const group = leafGroups[i];
          if (!group || !group.visible) continue;
          const current = leafAnim[i] ?? 1;
          if (current < 1) {
            leafAnim[i] = Math.min(1, current + dtSec * 3);
            group.scale.setScalar(easeOutCubic(leafAnim[i] ?? 1));
          }
        }
        if (flowerVisible && flowerAnim < 1) {
          flowerAnim = Math.min(1, flowerAnim + dtSec * 2.4);
          flower.scale.setScalar(easeOutCubic(flowerAnim));
        }
        for (let i = 0; i < 3; i += 1) {
          const group = fruitGroups[i];
          if (!group || !group.visible) continue;
          const current = fruitAnim[i] ?? 1;
          if (current < 1) {
            fruitAnim[i] = Math.min(1, current + dtSec * 3);
            group.scale.setScalar(easeOutCubic(fruitAnim[i] ?? 1));
          }
        }
        plantDirty =
          leafGroups.some((group, i) => group.visible && (leafAnim[i] ?? 1) < 1) ||
          (flowerVisible && flowerAnim < 1) ||
          fruitGroups.some((group, i) => group.visible && (fruitAnim[i] ?? 1) < 1);
        active = plantDirty;
      }

      if (cheerLeft > 0) {
        cheerLeft = Math.max(0, cheerLeft - dtSec);
        const progress = 1 - cheerLeft / CHEER_DURATION;
        const offset = Math.sin(Math.min(1, progress) * Math.PI) * 0.16;
        applyAvatarMatrices(offset);
        if (cheerLeft === 0) applyAvatarMatrices(0);
        active = true;
      }
      return active;
    },

    dispose() {
      bodyGeo.dispose();
      headGeo.dispose();
      bodyMat.dispose();
      headMat.dispose();
      bunGeo.dispose();
      bunMat.dispose();
      bandGeo.dispose();
      cupGeo.dispose();
      phoneMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      leafGeo.dispose();
      petalGeo.dispose();
      fruitGeo.dispose();
      fruitMat.dispose();
      items.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.dispose();
        }
      });
    },
  };

  return handle;
}
