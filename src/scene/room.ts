import * as THREE from 'three';
import { COLS, ROWS, seatCol, seatIdOf, seatRow } from '../domain/seats';

const COL_SPACING = 1.72;
const ROW_SPACING = 1.62;
const FRONT_ROW_Z = -2.42;

export function columnX(col: number): number {
  return (col - (COLS - 1) / 2) * COL_SPACING;
}

export function rowZ(row: number): number {
  return FRONT_ROW_Z + row * ROW_SPACING;
}

/** 책상 상판 중심 */
export function seatDeskPosition(seatId: string): { x: number; z: number } {
  return { x: columnX(seatCol(seatId)), z: rowZ(seatRow(seatId)) - 0.08 };
}

/** 아바타가 앉는 자리 */
export function seatAvatarPosition(seatId: string): { x: number; z: number } {
  return { x: columnX(seatCol(seatId)), z: rowZ(seatRow(seatId)) + 0.52 };
}

/** 이름표·상태 배지가 붙는 머리 위 좌표 */
export function seatLabelAnchor(seatId: string): { x: number; y: number; z: number } {
  const p = seatAvatarPosition(seatId);
  return { x: p.x, y: 2.12, z: p.z };
}

/** 상판 인스턴스 index → 좌석 id (행 우선) */
export function seatIdFromInstance(instanceId: number): string {
  return seatIdOf(Math.floor(instanceId / COLS), instanceId % COLS);
}

function roundedRect(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function makeBoardTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#2e4436';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#c9b48d';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f2e9d5';
  ctx.font = '700 66px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText('오늘도 조용히, 같이 공부해요', 512, 150);

  ctx.fillStyle = '#c5d2b6';
  ctx.font = '500 38px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText('모각실 · 3D 우리 반 자습실', 512, 236);

  ctx.strokeStyle = '#93a789';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(330, 286);
  ctx.quadraticCurveTo(512, 304, 694, 286);
  ctx.stroke();

  ctx.fillStyle = '#a9bb9c';
  ctx.font = '500 30px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.fillText('25분 집중 · 5분 휴식 · 천천히 오래', 512, 326);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  return mesh;
}

export type RoomHandle = {
  deskTopMesh: THREE.InstancedMesh;
  updateClock(now: number): void;
};

export function createRoom(scene: THREE.Scene): RoomHandle {
  scene.background = new THREE.Color('#e3d4b8');

  const hemisphere = new THREE.HemisphereLight(0xfff5e2, 0x6f604b, 1.25);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xffe7c0, 0.95);
  sun.position.set(-7, 10, 6);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xe6eef2, 0.28);
  fill.position.set(7, 6, -4);
  scene.add(fill);

  // 바닥
  const floorMat = new THREE.MeshLambertMaterial({ color: 0xb5946e });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // 책상 아래 깔린 둥근 러그
  const rugGeo = new THREE.ShapeGeometry(roundedRect(11.3, 7.5, 0.9));
  rugGeo.rotateX(-Math.PI / 2);
  const rug = new THREE.Mesh(rugGeo, new THREE.MeshLambertMaterial({ color: 0xa2ad91 }));
  rug.position.set(0, 0.008, -0.15);
  scene.add(rug);

  // 벽 3면 (천장·뒷벽은 시야를 위해 두지 않는다)
  const wallFront = new THREE.Mesh(
    new THREE.BoxGeometry(14.4, 5.4, 0.16),
    new THREE.MeshLambertMaterial({ color: 0xd9c8a8 }),
  );
  wallFront.position.set(0, 2.7, -5.08);
  scene.add(wallFront);

  const wallMat = new THREE.MeshLambertMaterial({ color: 0xccb996 });
  const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.4, 10.2), wallMat);
  wallLeft.position.set(-7.08, 2.7, 0);
  scene.add(wallLeft);
  const wallRight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.4, 10.2), wallMat);
  wallRight.position.set(7.08, 2.7, 0);
  scene.add(wallRight);

  // 걸레받이 느낌의 얇은 띠
  const skirtingMat = new THREE.MeshLambertMaterial({ color: 0x8f7b60 });
  const skirtingFront = new THREE.Mesh(new THREE.BoxGeometry(13.9, 0.16, 0.05), skirtingMat);
  skirtingFront.position.set(0, 0.08, -4.97);
  scene.add(skirtingFront);

  // 칠판
  const boardFrame = new THREE.Mesh(
    new THREE.PlaneGeometry(5.7, 2.28),
    new THREE.MeshLambertMaterial({ color: 0x8a6e4c }),
  );
  boardFrame.position.set(0, 2.38, -4.985);
  scene.add(boardFrame);
  const boardTexture = makeBoardTexture();
  const boardMat = boardTexture
    ? new THREE.MeshBasicMaterial({ map: boardTexture })
    : new THREE.MeshBasicMaterial({ color: 0x2e4436 });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.0), boardMat);
  board.position.set(0, 2.38, -4.97);
  scene.add(board);

  // 왼쪽 벽 창문 2개
  const frameMat = new THREE.MeshLambertMaterial({ color: 0xe9dfca });
  const glassMat = new THREE.MeshBasicMaterial({ color: 0xcfe2e4 });
  const barMat = new THREE.MeshLambertMaterial({ color: 0xd9cdb4 });
  for (const z of [-1.9, 1.7]) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 2.45), glassMat);
    glass.position.set(-6.985, 2.75, z);
    glass.rotation.y = Math.PI / 2;
    scene.add(glass);

    const frame = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 2.74), frameMat);
    frame.position.set(-6.995, 2.75, z);
    frame.rotation.y = Math.PI / 2;
    scene.add(frame);

    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.45, 0.07), barMat);
    vBar.position.set(-6.955, 2.75, z);
    scene.add(vBar);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 2.05), barMat);
    hBar.position.set(-6.955, 2.9, z);
    scene.add(hBar);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 2.3), frameMat);
    sill.position.set(-6.92, 1.38, z);
    scene.add(sill);
  }

  // 오른쪽 벽 시계 (분 단위로 갱신)
  const clockGroup = new THREE.Group();
  clockGroup.position.set(6.985, 3.35, -1.4);
  clockGroup.rotation.y = -Math.PI / 2;

  const clockRim = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 32),
    new THREE.MeshLambertMaterial({ color: 0x7a6549 }),
  );
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 32),
    new THREE.MeshBasicMaterial({ color: 0xf3ead6 }),
  );
  clockFace.position.z = 0.006;
  clockGroup.add(clockRim, clockFace);

  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(i % 3 === 0 ? 0.035 : 0.02, 0.05, 0.01),
      new THREE.MeshBasicMaterial({ color: 0x5f513f }),
    );
    tick.position.set(Math.sin(angle) * 0.38, Math.cos(angle) * 0.38, 0.012);
    tick.rotation.z = -angle;
    clockGroup.add(tick);
  }

  const handMat = new THREE.MeshBasicMaterial({ color: 0x4a3d2e });
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.01), handMat);
  hourHand.geometry.translate(0, 0.12, 0);
  hourHand.position.z = 0.02;
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.34, 0.01), handMat);
  minuteHand.geometry.translate(0, 0.17, 0);
  minuteHand.position.z = 0.028;
  const clockPin = new THREE.Mesh(
    new THREE.CircleGeometry(0.035, 12),
    new THREE.MeshBasicMaterial({ color: 0xc66b3d }),
  );
  clockPin.position.z = 0.034;
  clockGroup.add(hourHand, minuteHand, clockPin);
  scene.add(clockGroup);

  const updateClock = (now: number) => {
    const d = new Date(now);
    const minutes = d.getMinutes() + d.getSeconds() / 60;
    const hours = (d.getHours() % 12) + minutes / 60;
    minuteHand.rotation.z = -(minutes / 60) * Math.PI * 2;
    hourHand.rotation.z = -(hours / 12) * Math.PI * 2;
  };
  updateClock(Date.now());

  // 책상·의자·그림자 (인스턴싱)
  const count = ROWS * COLS;
  const woodTop = new THREE.MeshLambertMaterial({ color: 0xc4915e });
  const woodLeg = new THREE.MeshLambertMaterial({ color: 0x7a6249 });
  const sageChair = new THREE.MeshLambertMaterial({ color: 0x7d8f73 });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x2e2a20,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  const deskTop = instanced(new THREE.BoxGeometry(1.12, 0.06, 0.58), woodTop, count);
  const deskLegs = instanced(new THREE.BoxGeometry(0.06, 0.72, 0.5), woodLeg, count * 2);
  const chairSeat = instanced(new THREE.BoxGeometry(0.48, 0.05, 0.46), sageChair, count);
  const chairBack = instanced(new THREE.BoxGeometry(0.48, 0.34, 0.05), sageChair, count);
  const shadowGeo = new THREE.CircleGeometry(0.8, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadows = instanced(shadowGeo, shadowMat, count);

  const dummy = new THREE.Object3D();
  let deskIndex = 0;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const seatId = seatIdOf(row, col);
      const desk = seatDeskPosition(seatId);
      const zRow = rowZ(row);
      const x = desk.x;

      dummy.position.set(x, 0.75, desk.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      deskTop.setMatrixAt(deskIndex, dummy.matrix);

      dummy.position.set(x - 0.47, 0.36, desk.z);
      dummy.updateMatrix();
      deskLegs.setMatrixAt(deskIndex * 2, dummy.matrix);
      dummy.position.set(x + 0.47, 0.36, desk.z);
      dummy.updateMatrix();
      deskLegs.setMatrixAt(deskIndex * 2 + 1, dummy.matrix);

      dummy.position.set(x, 0.45, zRow + 0.52);
      dummy.updateMatrix();
      chairSeat.setMatrixAt(deskIndex, dummy.matrix);

      dummy.position.set(x, 0.63, zRow + 0.76);
      dummy.updateMatrix();
      chairBack.setMatrixAt(deskIndex, dummy.matrix);

      dummy.position.set(x, 0.014, zRow + 0.2);
      dummy.scale.set(0.95, 1, 1.55);
      dummy.updateMatrix();
      shadows.setMatrixAt(deskIndex, dummy.matrix);
      dummy.scale.set(1, 1, 1);

      deskIndex += 1;
    }
  }
  for (const mesh of [deskTop, deskLegs, chairSeat, chairBack, shadows]) {
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  }

  return { deskTopMesh: deskTop, updateClock };
}
