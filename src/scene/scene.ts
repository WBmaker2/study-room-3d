import * as THREE from 'three';
import type { RoomTheme } from '../domain/types';
import { formatClock } from '../domain/timer';
import { h, icon } from '../ui/dom';
import type { IconName } from '../ui/icons';
import { createAvatars, type AvatarSpec } from './avatars';
import { ClassroomCamera } from './camera';
import { createQualityGovernor, detectLowEndDevice } from './quality';
import { createRoom, seatIdFromInstance, seatLabelAnchor } from './room';

export type SceneStatus = 'focusing' | 'break' | 'away' | 'idle';

export type ScenePeer = {
  seatId: string;
  name: string;
  avatarColor: string;
  status: SceneStatus;
  statusLabel: string;
  remainingSec: number;
  isVirtual: boolean;
  isMe: boolean;
  accessory?: number;
};

export type SceneViewModel = {
  mySeatId: string | null;
  nickname: string;
  avatarColor: string;
  lampColor: string;
  accessory: number;
  plantStage: number;
  hasFlower: boolean;
  fruits: number;
  books: number;
  goalText: string | null;
  roomTheme: RoomTheme;
  raining: boolean;
  hour: number;
  peers: ScenePeer[];
  reducedMotion: boolean;
};

export type SceneCallbacks = {
  onSeatClick(seatId: string): void;
  onContextLost(): void;
  onSuggest2d(): void;
};

export type SceneHandle = {
  update(vm: SceneViewModel): void;
  rotateBy(yawDeltaDeg: number): void;
  zoomBy(factor: number): void;
  resetView(): void;
  cheer(): void;
  showReaction(seatId: string, text: string): void;
  dispose(): void;
};

const STATUS_ICON: Record<SceneStatus, IconName> = {
  focusing: 'target',
  break: 'cup',
  away: 'moon',
  idle: 'clock',
};

type TagRefs = {
  root: HTMLElement;
  iconWrap: HTMLElement;
  status: HTMLElement;
  time: HTMLElement;
  lastIcon: IconName | '';
  lastStatus: string;
  lastTime: string;
  lastClass: string;
};

const CALIBRATION_FRAMES = 160;

/**
 * 3D 교실 장면. three·DOM·렌더러를 여기서만 다루고, 호출자는 뷰모델과 콜백만 주고받는다.
 * 변화가 있을 때만 렌더한다(시작 시 보정 프레임 뒤 유휴 시 루프 정지).
 * WebGL 렌더러를 만들지 못하면 예외를 던진다(호출자가 2D로 전환).
 */
export function createClassroomScene(
  container: HTMLElement,
  initial: SceneViewModel,
  callbacks: SceneCallbacks,
): SceneHandle {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'low-power',
      alpha: false,
    });
  } catch {
    throw new Error('webgl-init-failed');
  }

  const ac = new AbortController();
  const { signal } = ac;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  const cameraCtl = new ClassroomCamera();
  const lowEnd = detectLowEndDevice();
  const governor = createQualityGovernor({
    dpr: Math.min(window.devicePixelRatio || 1, 1.5),
    lowEnd,
    warmupFrames: 60,
  });
  renderer.setPixelRatio(governor.dpr);

  const canvas = renderer.domElement;
  canvas.className = 'scene-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    '3D 교실. 드래그하거나 방향키로 둘러보고, 빈 책상을 눌러 앉을 수 있어요. 2D 보기로 바꾸면 화면 낭독기로 모든 자리를 탐색할 수 있어요.',
  );
  canvas.tabIndex = 0;

  const overlay = h('div', { class: 'scene-labels' });
  container.append(canvas, overlay);

  const room = createRoom(scene, initial.roomTheme);
  const avatars = createAvatars(scene);

  let width = 1;
  let height = 1;
  let disposed = false;
  let labelsDirty = true;
  let needsRender = true;
  let loopRunning = false;
  let calibrating = CALIBRATION_FRAMES;
  let lastMs = performance.now();
  let currentVm: SceneViewModel = initial;
  let occupiedSeats = new Set<string>();
  let lastPlantStage: number | null = null;
  let lastHasFlower = false;
  let lastFruits = 0;
  let lastBooks = -1;
  let lastAvatarKey = '';
  let lastGoalText: string | null = null;
  let lastHour = -1;
  let lastRaining = false;
  let lastTheme: RoomTheme | null = null;

  const tags = new Map<string, TagRefs>();
  const labelVec = new THREE.Vector3();
  const bubbleTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function createTag(peer: ScenePeer): TagRefs {
    const iconWrap = h('span', { class: 'seat-tag__icon' });
    const status = h('span', { class: 'seat-tag__status' });
    const time = h('span', { class: 'seat-tag__time' });
    const name = h('span', { class: 'seat-tag__name' }, peer.name);
    const badge = h('span', { class: 'seat-tag__badge' }, peer.isMe ? '나' : '');
    if (!peer.isMe) badge.hidden = true;
    const root = h(
      'div',
      { class: 'seat-tag', 'data-seat': peer.seatId },
      h('span', { class: 'seat-tag__name-row' }, iconWrap, name, badge),
      h('span', { class: 'seat-tag__meta' }, status, time),
    );
    overlay.append(root);
    return {
      root,
      iconWrap,
      status,
      time,
      lastIcon: '',
      lastStatus: '',
      lastTime: '',
      lastClass: '',
    };
  }

  function paintTag(refs: TagRefs, peer: ScenePeer) {
    if (refs.lastIcon !== STATUS_ICON[peer.status]) {
      refs.lastIcon = STATUS_ICON[peer.status];
      refs.iconWrap.replaceChildren(icon(refs.lastIcon));
    }
    if (refs.lastStatus !== peer.statusLabel) {
      refs.lastStatus = peer.statusLabel;
      refs.status.textContent = peer.statusLabel;
    }
    const timeText = peer.remainingSec > 0 ? formatClock(peer.remainingSec * 1000) : '';
    if (refs.lastTime !== timeText) {
      refs.lastTime = timeText;
      refs.time.textContent = timeText;
    }
    const cls = [
      'seat-tag',
      `seat-tag--${peer.status}`,
      peer.isMe ? 'seat-tag--me' : '',
      peer.isVirtual ? 'seat-tag--virtual' : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (refs.lastClass !== cls) {
      refs.lastClass = cls;
      refs.root.className = cls;
    }
  }

  function updateTags(vm: SceneViewModel) {
    const alive = new Set<string>();
    for (const peer of vm.peers) {
      alive.add(peer.seatId);
      let refs = tags.get(peer.seatId);
      if (!refs) {
        refs = createTag(peer);
        tags.set(peer.seatId, refs);
      }
      paintTag(refs, peer);
    }
    for (const [seatId, refs] of [...tags.entries()]) {
      if (!alive.has(seatId)) {
        refs.root.remove();
        tags.delete(seatId);
      }
    }
  }

  function updateLabelPositions() {
    cameraCtl.apply(camera);
    camera.updateMatrixWorld();
    for (const [seatId, refs] of tags) {
      const anchor = seatLabelAnchor(seatId);
      labelVec.set(anchor.x, anchor.y, anchor.z).project(camera);
      const x = (labelVec.x * 0.5 + 0.5) * width;
      const y = (-labelVec.y * 0.5 + 0.5) * height;
      const offscreen =
        labelVec.z > 1 || x < -60 || x > width + 60 || y < -20 || y > height + 60;
      refs.root.style.display = offscreen ? 'none' : '';
      if (!offscreen) {
        refs.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
  }

  // --- 렌더 요청과 루프 ---
  function ensureLoop() {
    if (disposed || loopRunning || document.hidden) return;
    loopRunning = true;
    lastMs = performance.now();
    renderer.setAnimationLoop(frame);
  }

  function requestRender() {
    needsRender = true;
    ensureLoop();
  }

  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    cameraCtl.setAspect(camera.aspect);
    labelsDirty = true;
    requestRender();
  }

  // --- 좌석 클릭(레이캐스트)과 카메라 조작 ---
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function seatAtClient(clientX: number, clientY: number): string | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(room.deskTopMesh, false);
    const hit = hits[0];
    if (!hit || hit.instanceId === undefined) return null;
    return seatIdFromInstance(hit.instanceId);
  }

  const pointers = new Map<number, { x: number; y: number }>();
  let dragStart = { x: 0, y: 0 };
  let dragLast = { x: 0, y: 0 };
  let moved = false;
  let pinching = false;
  let pinchStartDist = 1;
  let pinchStartZoom = 1;

  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // 일부 브라우저는 캡처를 거부할 수 있다
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        dragStart = { x: event.clientX, y: event.clientY };
        dragLast = { ...dragStart };
        moved = false;
        pinching = false;
      } else if (pointers.size === 2) {
        const list = [...pointers.values()];
        if (list[0] && list[1]) {
          pinching = true;
          moved = true;
          pinchStartDist = Math.max(1, distance(list[0], list[1]));
          pinchStartZoom = cameraCtl.values.zoom;
        }
      }
    },
    { signal },
  );

  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!pointers.has(event.pointerId)) {
        const seat = seatAtClient(event.clientX, event.clientY);
        canvas.style.cursor = seat && !occupiedSeats.has(seat) ? 'pointer' : '';
        return;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1 && !pinching) {
        if (Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) > 5) {
          moved = true;
        }
        if (moved) {
          cameraCtl.rotateDrag(event.clientX - dragLast.x, event.clientY - dragLast.y);
          dragLast = { x: event.clientX, y: event.clientY };
          labelsDirty = true;
          requestRender();
        }
      } else if (pointers.size === 2) {
        const list = [...pointers.values()];
        if (list[0] && list[1]) {
          const dist = distance(list[0], list[1]);
          cameraCtl.setZoom(pinchStartZoom * (dist / pinchStartDist), currentVm.reducedMotion);
          labelsDirty = true;
          requestRender();
        }
      }
    },
    { signal },
  );

  const endPointer = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    const wasSingle = pointers.size === 1;
    pointers.delete(event.pointerId);
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      // 이미 해제됐을 수 있다
    }
    if (pointers.size === 0) {
      const shouldClick = event.type === 'pointerup' && wasSingle && !moved && !pinching;
      pinching = false;
      if (shouldClick) {
        const seat = seatAtClient(event.clientX, event.clientY);
        if (seat && !occupiedSeats.has(seat)) callbacks.onSeatClick(seat);
      }
    } else if (pointers.size === 1) {
      const rest = [...pointers.values()][0];
      if (rest) {
        dragStart = { ...rest };
        dragLast = { ...rest };
      }
      pinching = false;
      moved = true;
    }
  };
  canvas.addEventListener('pointerup', endPointer, { signal });
  canvas.addEventListener('pointercancel', endPointer, { signal });

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      cameraCtl.zoomBy(Math.exp(-event.deltaY * 0.0012), currentVm.reducedMotion);
      labelsDirty = true;
      requestRender();
    },
    { passive: false, signal },
  );

  canvas.addEventListener(
    'keydown',
    (event) => {
      const instant = currentVm.reducedMotion;
      if (event.key === 'ArrowLeft') cameraCtl.rotateBy(-8, 0, instant);
      else if (event.key === 'ArrowRight') cameraCtl.rotateBy(8, 0, instant);
      else if (event.key === 'ArrowUp') cameraCtl.zoomBy(1.12, instant);
      else if (event.key === 'ArrowDown') cameraCtl.zoomBy(1 / 1.12, instant);
      else if (event.key === 'Home') cameraCtl.reset(instant);
      else return;
      event.preventDefault();
      labelsDirty = true;
      requestRender();
    },
    { signal },
  );

  // --- 프레임 루프: 그릴 것이 있을 때만 렌더 ---
  function frame(ms: number) {
    if (disposed) return;
    const dtMs = ms - lastMs;
    lastMs = ms;
    const dt = Math.min(0.1, Math.max(0, dtMs / 1000));
    let keepGoing = false;

    if (calibrating > 0) {
      needsRender = true;
      keepGoing = true;
    }
    if (cameraCtl.update(dt)) {
      labelsDirty = true;
      needsRender = true;
      keepGoing = true;
    }
    if (avatars.update(dt)) {
      needsRender = true;
      keepGoing = true;
    }
    if (needsRender) {
      cameraCtl.apply(camera);
      renderer.render(scene, camera);
      if (labelsDirty) {
        updateLabelPositions();
        labelsDirty = false;
      }
      needsRender = false;
      const decision = governor.recordFrame(dtMs);
      if (decision.changed) {
        renderer.setPixelRatio(decision.dpr);
        renderer.setSize(width, height, false);
        labelsDirty = true;
        needsRender = true;
        keepGoing = true;
      }
      if (decision.suggest2d) callbacks.onSuggest2d();
    }
    if (calibrating > 0) calibrating -= 1;
    if (!keepGoing) {
      renderer.setAnimationLoop(null);
      loopRunning = false;
    }
  }

  function onVisibility() {
    if (disposed) return;
    if (document.hidden) {
      renderer.setAnimationLoop(null);
      loopRunning = false;
    } else {
      governor.resetSample();
      needsRender = true;
      ensureLoop();
    }
  }
  document.addEventListener('visibilitychange', onVisibility, { signal });

  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      if (disposed) return;
      renderer.setAnimationLoop(null);
      loopRunning = false;
      callbacks.onContextLost();
    },
    { signal },
  );

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function update(vm: SceneViewModel) {
    let geometryChanged = false;
    currentVm = vm;

    // 테마·분위기·칠판
    if (lastTheme !== vm.roomTheme) {
      lastTheme = vm.roomTheme;
      room.setTheme(vm.roomTheme);
      geometryChanged = true;
    }
    if (lastHour !== vm.hour || lastRaining !== vm.raining) {
      lastHour = vm.hour;
      lastRaining = vm.raining;
      room.setAmbience({ hour: vm.hour, raining: vm.raining });
      geometryChanged = true;
    }
    if (lastGoalText !== vm.goalText) {
      lastGoalText = vm.goalText;
      room.setGoalText(vm.goalText);
      geometryChanged = true;
    }

    // 아바타
    occupiedSeats = new Set(vm.peers.map((peer) => peer.seatId));
    const specs: AvatarSpec[] = vm.peers.map((peer) => ({
      seatId: peer.seatId,
      color: peer.isMe ? vm.avatarColor : peer.avatarColor,
      isMe: peer.isMe,
      accessory: peer.isMe ? vm.accessory : (peer.accessory ?? 0),
    }));
    const avatarKey = `${JSON.stringify(specs)}|${vm.mySeatId ?? ''}|${vm.lampColor}`;
    if (avatarKey !== lastAvatarKey) {
      lastAvatarKey = avatarKey;
      avatars.setAvatars(specs);
      avatars.setMySeat(vm.mySeatId, vm.lampColor);
      geometryChanged = true;
    }

    // 화분·열매·책
    const animatePlant =
      !vm.reducedMotion &&
      lastPlantStage !== null &&
      (vm.plantStage > lastPlantStage ||
        (vm.hasFlower && !lastHasFlower) ||
        vm.fruits > lastFruits);
    if (
      lastPlantStage === null ||
      vm.plantStage !== lastPlantStage ||
      vm.hasFlower !== lastHasFlower ||
      vm.fruits !== lastFruits
    ) {
      avatars.setPlant(vm.plantStage, vm.hasFlower, vm.fruits, animatePlant);
      lastPlantStage = vm.plantStage;
      lastHasFlower = vm.hasFlower;
      lastFruits = vm.fruits;
      geometryChanged = true;
    }
    if (vm.books !== lastBooks) {
      lastBooks = vm.books;
      avatars.setBooks(vm.books);
      geometryChanged = true;
    }

    updateTags(vm);
    labelsDirty = true;

    if (geometryChanged) {
      requestRender();
    } else {
      updateLabelPositions();
      labelsDirty = false;
    }
  }

  update(initial);
  cameraCtl.apply(camera);
  if (initial.reducedMotion) cameraCtl.reset(true);
  if (import.meta.env.DEV) {
    (window as unknown as { __mogaksilScene?: unknown }).__mogaksilScene = {
      camera: () => cameraCtl.values,
      dpr: () => governor.dpr,
      lowEnd,
    };
  }
  // 첫 프레임을 바로 그려 라벨 위치를 맞춘 뒤 보정 루프를 시작한다
  cameraCtl.apply(camera);
  renderer.render(scene, camera);
  updateLabelPositions();
  labelsDirty = false;
  needsRender = false;
  if (!document.hidden) ensureLoop();

  return {
    update,
    rotateBy(yawDeltaDeg) {
      cameraCtl.rotateBy(yawDeltaDeg, 0, currentVm.reducedMotion);
      labelsDirty = true;
      requestRender();
    },
    zoomBy(factor) {
      cameraCtl.zoomBy(factor, currentVm.reducedMotion);
      labelsDirty = true;
      requestRender();
    },
    resetView() {
      cameraCtl.reset(currentVm.reducedMotion);
      labelsDirty = true;
      requestRender();
    },
    cheer() {
      avatars.startCheer();
      requestRender();
    },
    showReaction(seatId, text) {
      const refs = tags.get(seatId);
      if (!refs) return;
      const previous = bubbleTimers.get(seatId);
      if (previous !== undefined) clearTimeout(previous);
      refs.root.querySelector('.seat-bubble')?.remove();
      const bubble = h('span', { class: 'seat-bubble' }, text);
      refs.root.append(bubble);
      const timer = setTimeout(() => {
        bubble.remove();
        bubbleTimers.delete(seatId);
      }, 3000);
      bubbleTimers.set(seatId, timer);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const timer of bubbleTimers.values()) clearTimeout(timer);
      bubbleTimers.clear();
      ac.abort();
      observer.disconnect();
      renderer.setAnimationLoop(null);
      avatars.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            const anyMat = mat as THREE.MeshBasicMaterial;
            if (anyMat.map) anyMat.map.dispose();
            mat.dispose();
          }
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      overlay.remove();
    },
  };
}
