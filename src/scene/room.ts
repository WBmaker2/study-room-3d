import * as THREE from 'three';
import { COLS, ROWS, seatCol, seatIdOf, seatRow } from '../domain/seats';
import type { RoomTheme } from '../domain/types';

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

export type RoomThemePalette = {
  bg: number;
  floor: number;
  rug: number;
  wallFront: number;
  wallSide: number;
  deskTop: number;
  deskLeg: number;
  chair: number;
  boardFrame: number;
  skirting: number;
  frame: number;
  glass: number;
};

export const ROOM_PALETTES: Record<RoomTheme, RoomThemePalette> = {
  classic: {
    bg: 0xe3d4b8,
    floor: 0xb5946e,
    rug: 0xa2ad91,
    wallFront: 0xd9c8a8,
    wallSide: 0xccb996,
    deskTop: 0xc4915e,
    deskLeg: 0x7a6249,
    chair: 0x7d8f73,
    boardFrame: 0x8a6e4c,
    skirting: 0x8f7b60,
    frame: 0xe9dfca,
    glass: 0xcfe2e4,
  },
  library: {
    bg: 0xd7cdb9,
    floor: 0x8e6e50,
    rug: 0x7f8f78,
    wallFront: 0xc9bca4,
    wallSide: 0xb9aa8f,
    deskTop: 0x915f3f,
    deskLeg: 0x5e4632,
    chair: 0x6f7f6a,
    boardFrame: 0x6f5537,
    skirting: 0x74604a,
    frame: 0xdccfb8,
    glass: 0xc9d7d6,
  },
  sunset: {
    bg: 0xe8c9af,
    floor: 0xb08263,
    rug: 0xb1957d,
    wallFront: 0xe0c4a8,
    wallSide: 0xd2b294,
    deskTop: 0xa86a48,
    deskLeg: 0x6b4a38,
    chair: 0x9a7a63,
    boardFrame: 0x7a5438,
    skirting: 0x8d6a51,
    frame: 0xf0ddc7,
    glass: 0xf1d3b3,
  },
};

export type RoomAmbience = { hour: number; raining: boolean };

export type RoomHandle = {
  deskTopMesh: THREE.InstancedMesh;
  updateClock(now: number): void;
  setTheme(theme: RoomTheme): void;
  setAmbience(ambience: RoomAmbience): void;
  setGoalText(goal: string | null): void;
};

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

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  return mesh;
}

const FONT_STACK = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

function wrapBoardText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < chars.length; i += 1) {
    const next = line + chars[i];
    if (ctx.measureText(next).width > maxWidth && line.length > 0) {
      if (lines.length === maxLines - 1) {
        let rest = chars.slice(i).join('');
        while (rest.length > 0 && ctx.measureText(`${line}…`).width > maxWidth) {
          line = Array.from(line).slice(0, -1).join('');
        }
        lines.push(`${line}…`);
        return lines;
      }
      lines.push(line);
      line = chars[i] ?? '';
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawBoard(
  ctx: CanvasRenderingContext2D,
  texture: THREE.CanvasTexture,
  goal: string | null,
): void {
  ctx.fillStyle = '#2e4436';
  ctx.fillRect(0, 0, 1024, 384);
  ctx.strokeStyle = '#c9b48d';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 1024 - 36, 384 - 36);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (goal && goal.length > 0) {
    ctx.fillStyle = '#c5d2b6';
    ctx.font = `600 34px ${FONT_STACK}`;
    ctx.fillText('오늘의 목표', 512, 88);
    ctx.fillStyle = '#f2e9d5';
    ctx.font = `700 58px ${FONT_STACK}`;
    const lines = wrapBoardText(ctx, goal, 850, 2);
    lines.forEach((line, index) => {
      const y = lines.length === 1 ? 205 : 158 + index * 72;
      ctx.fillText(line, 512, y);
    });
    ctx.fillStyle = '#a9bb9c';
    ctx.font = `500 30px ${FONT_STACK}`;
    ctx.fillText('모각실 · 오늘도 조용히 함께해요', 512, 334);
  } else {
    ctx.fillStyle = '#f2e9d5';
    ctx.font = `700 66px ${FONT_STACK}`;
    ctx.fillText('오늘도 조용히, 같이 공부해요', 512, 150);
    ctx.fillStyle = '#c5d2b6';
    ctx.font = `500 38px ${FONT_STACK}`;
    ctx.fillText('모각실 · 3D 우리 반 자습실', 512, 236);
    ctx.strokeStyle = '#93a789';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(330, 286);
    ctx.quadraticCurveTo(512, 304, 694, 286);
    ctx.stroke();
    ctx.fillStyle = '#a9bb9c';
    ctx.font = `500 30px ${FONT_STACK}`;
    ctx.fillText('25분 집중 · 5분 휴식 · 천천히 오래', 512, 326);
  }
  texture.needsUpdate = true;
}

const DAY_SKY = new THREE.Color('#fff5e2');
const DAY_GROUND = new THREE.Color('#6f604b');
const DAY_SUN = new THREE.Color('#ffe7c0');
const NIGHT_SKY = new THREE.Color('#8e9fc7');
const NIGHT_GROUND = new THREE.Color('#2b2a26');
const NIGHT_SUN = new THREE.Color('#9fb2df');
const EVENING_SKY = new THREE.Color('#ffd6b0');
const EVENING_SUN = new THREE.Color('#ffb277');
const DAWN_SKY = new THREE.Color('#ffe3cf');
const DAWN_SUN = new THREE.Color('#ffc79a');
const RAIN_TINT = new THREE.Color('#c7d3dd');
const RAIN_SUN = new THREE.Color('#c9d4e0');
const RAIN_BG = new THREE.Color('#7f8c99');
const NIGHT_BG = new THREE.Color('#1c2233');
const EVENING_BG = new THREE.Color('#b7714f');
const DAWN_BG = new THREE.Color('#d9a98c');

export function createRoom(scene: THREE.Scene, theme: RoomTheme = 'classic'): RoomHandle {
  let currentTheme: RoomTheme = theme;
  let ambience: RoomAmbience = { hour: new Date().getHours(), raining: false };

  const hemisphere = new THREE.HemisphereLight(DAY_SKY.getHex(), DAY_GROUND.getHex(), 1.25);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(DAY_SUN.getHex(), 0.95);
  sun.position.set(-7, 10, 6);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xe6eef2, 0.28);
  fill.position.set(7, 6, -4);
  scene.add(fill);

  // 바닥·러그
  const floorMat = new THREE.MeshLambertMaterial();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const rugMat = new THREE.MeshLambertMaterial();
  const rugGeo = new THREE.ShapeGeometry(roundedRect(11.3, 7.5, 0.9));
  rugGeo.rotateX(-Math.PI / 2);
  const rug = new THREE.Mesh(rugGeo, rugMat);
  rug.position.set(0, 0.008, -0.15);
  scene.add(rug);

  // 벽 3면
  const wallFrontMat = new THREE.MeshLambertMaterial();
  const wallFront = new THREE.Mesh(new THREE.BoxGeometry(14.4, 5.4, 0.16), wallFrontMat);
  wallFront.position.set(0, 2.7, -5.08);
  scene.add(wallFront);

  const wallSideMat = new THREE.MeshLambertMaterial();
  const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.4, 10.2), wallSideMat);
  wallLeft.position.set(-7.08, 2.7, 0);
  scene.add(wallLeft);
  const wallRight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.4, 10.2), wallSideMat);
  wallRight.position.set(7.08, 2.7, 0);
  scene.add(wallRight);

  const skirtingMat = new THREE.MeshLambertMaterial();
  const skirtingFront = new THREE.Mesh(new THREE.BoxGeometry(13.9, 0.16, 0.05), skirtingMat);
  skirtingFront.position.set(0, 0.08, -4.97);
  scene.add(skirtingFront);

  // 칠판 (오늘의 목표 문구를 그리는 캔버스 텍스처)
  const boardFrameMat = new THREE.MeshLambertMaterial();
  const boardFrame = new THREE.Mesh(new THREE.PlaneGeometry(5.7, 2.28), boardFrameMat);
  boardFrame.position.set(0, 2.38, -4.985);
  scene.add(boardFrame);

  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 1024;
  boardCanvas.height = 384;
  const boardCtx = boardCanvas.getContext('2d');
  const boardTexture = new THREE.CanvasTexture(boardCanvas);
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  boardTexture.anisotropy = 4;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 2.0),
    new THREE.MeshBasicMaterial({ map: boardTexture }),
  );
  board.position.set(0, 2.38, -4.97);
  scene.add(board);
  if (boardCtx) drawBoard(boardCtx, boardTexture, null);
  else {
    (board.material as THREE.MeshBasicMaterial).map = null;
    (board.material as THREE.MeshBasicMaterial).color.setHex(0x2e4436);
    (board.material as THREE.MeshBasicMaterial).needsUpdate = true;
  }

  // 창문 2개
  const frameMat = new THREE.MeshLambertMaterial();
  const glassMat = new THREE.MeshBasicMaterial();
  for (const z of [-1.9, 1.7]) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 2.45), glassMat);
    glass.position.set(-6.985, 2.75, z);
    glass.rotation.y = Math.PI / 2;
    scene.add(glass);

    const frame = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 2.74), frameMat);
    frame.position.set(-6.995, 2.75, z);
    frame.rotation.y = Math.PI / 2;
    scene.add(frame);

    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.45, 0.07), frameMat);
    vBar.position.set(-6.955, 2.75, z);
    scene.add(vBar);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 2.05), frameMat);
    hBar.position.set(-6.955, 2.9, z);
    scene.add(hBar);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 2.3), frameMat);
    sill.position.set(-6.92, 1.38, z);
    scene.add(sill);
  }

  // 오른쪽 벽 시계 (실제 로컬 시각)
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

  const tickMat = new THREE.MeshBasicMaterial({ color: 0x5f513f });
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(i % 3 === 0 ? 0.035 : 0.02, 0.05, 0.01),
      tickMat,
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

  // 책상·의자·그림자 (인스턴싱)
  const count = ROWS * COLS;
  const woodTop = new THREE.MeshLambertMaterial();
  const woodLeg = new THREE.MeshLambertMaterial();
  const sageChair = new THREE.MeshLambertMaterial();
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

  function applyAmbience(): void {
    const p = ROOM_PALETTES[currentTheme];
    const hour = ((Math.floor(ambience.hour) % 24) + 24) % 24;
    const sky = DAY_SKY.clone();
    const ground = DAY_GROUND.clone();
    const sunColor = DAY_SUN.clone();
    const bg = new THREE.Color(p.bg);
    const glass = new THREE.Color(p.glass);
    let hemiIntensity = 1.25;
    let sunIntensity = 0.95;
    let fillIntensity = 0.28;
    let night = false;

    if (hour >= 21 || hour < 6) {
      night = true;
      sky.copy(NIGHT_SKY);
      ground.copy(NIGHT_GROUND);
      sunColor.copy(NIGHT_SUN);
      hemiIntensity = 0.8;
      sunIntensity = 0.42;
      fillIntensity = 0.2;
      bg.lerp(NIGHT_BG, 0.72);
      glass.set('#1f2c47');
    } else if (hour < 8) {
      sky.copy(DAWN_SKY);
      sunColor.copy(DAWN_SUN);
      hemiIntensity = 1.05;
      sunIntensity = 0.8;
      bg.lerp(DAWN_BG, 0.35);
      glass.set('#f0c9b0');
    } else if (hour >= 17) {
      sky.copy(EVENING_SKY);
      sunColor.copy(EVENING_SUN);
      hemiIntensity = 1.02;
      sunIntensity = 0.85;
      bg.lerp(EVENING_BG, 0.4);
      glass.set('#e9b48f');
    }

    if (ambience.raining) {
      hemiIntensity *= 0.82;
      sunIntensity *= 0.5;
      fillIntensity *= 1.3;
      sky.lerp(RAIN_TINT, 0.5);
      sunColor.lerp(RAIN_SUN, 0.6);
      bg.lerp(RAIN_BG, 0.35);
      glass.set(night ? '#202c3d' : '#8fa6ba');
    }

    hemisphere.color.copy(sky);
    hemisphere.groundColor.copy(ground);
    hemisphere.intensity = hemiIntensity;
    sun.color.copy(sunColor);
    sun.intensity = sunIntensity;
    fill.intensity = fillIntensity;
    scene.background = bg;
    glassMat.color.copy(glass);
  }

  function setTheme(next: RoomTheme): void {
    currentTheme = next;
    const p = ROOM_PALETTES[next];
    floorMat.color.setHex(p.floor);
    rugMat.color.setHex(p.rug);
    wallFrontMat.color.setHex(p.wallFront);
    wallSideMat.color.setHex(p.wallSide);
    skirtingMat.color.setHex(p.skirting);
    boardFrameMat.color.setHex(p.boardFrame);
    frameMat.color.setHex(p.frame);
    woodTop.color.setHex(p.deskTop);
    woodLeg.color.setHex(p.deskLeg);
    sageChair.color.setHex(p.chair);
    applyAmbience();
  }

  setTheme(theme);
  updateClock(Date.now());

  return {
    deskTopMesh: deskTop,
    updateClock,
    setTheme,
    setAmbience(next) {
      ambience = { ...next };
      applyAmbience();
    },
    setGoalText(goal) {
      if (boardCtx) drawBoard(boardCtx, boardTexture, goal);
    },
  };
}
