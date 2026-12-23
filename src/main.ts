import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { bootstrap } from './app/bootstrap';
import { createController, type AppController } from './app/controller';
import { createKeyValueStore, type StorageLike } from './app/storage';
import { detectWebGL } from './app/webgl';
import { createAudioEngine } from './audio/engine';
import { mountClassroom } from './ui/classroom';
import { mountOnboarding } from './ui/onboarding';
import { mountToasts } from './ui/toast';

const liveRegion = document.getElementById('live-region');
function announce(message: string): void {
  if (!liveRegion) return;
  liveRegion.textContent = '';
  window.setTimeout(() => {
    liveRegion.textContent = message;
  }, 40);
}

function getLocalStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const backends: StorageLike[] = [];
const local = getLocalStorage();
if (local) backends.push(local);
const kv = createKeyValueStore(backends);
const boot = bootstrap(kv, Date.now());

let controller!: AppController;
const audio = createAudioEngine({
  onBackgroundError: () => {
    controller?.showToast('소리를 불러오지 못했어요. 연결을 확인하거나 다른 소리를 골라 주세요.');
  },
});
controller = createController({ kv, boot, audio, announce });

// 3D를 쓸 수 없는 기기·브라우저면 three.js를 불러오지 않고 2D로 시작한다.
if (!detectWebGL()) controller.reportWebglUnsupported();

const screenRoot = document.getElementById('app');
if (!screenRoot) throw new Error('#app root not found');

const toastRoot = document.createElement('div');
toastRoot.id = 'toast-root';
toastRoot.className = 'toast-root';
const dialogRoot = document.createElement('div');
dialogRoot.id = 'dialog-root';
document.body.append(toastRoot, dialogRoot);

mountToasts(toastRoot, controller);

// ---------- 화면 전환 ----------
type ScreenName = 'onboarding' | 'classroom';
let currentScreen: ScreenName | null = null;
let unmountScreen: (() => void) | null = null;

function renderScreen(): void {
  const desired: ScreenName = controller.store.getState().profile ? 'classroom' : 'onboarding';
  if (desired === currentScreen) return;
  unmountScreen?.();
  unmountScreen = null;
  currentScreen = desired;
  unmountScreen =
    desired === 'classroom'
      ? mountClassroom(screenRoot as HTMLElement, controller)
      : mountOnboarding(screenRoot as HTMLElement, controller);
  window.scrollTo(0, 0);
}

// ---------- 모션 줄이기 (기기 설정 또는 사용자 설정) ----------
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
function applyMotionFlag(): void {
  const effective = motionQuery.matches || controller.store.getState().settings.reducedMotion;
  document.documentElement.dataset.reducedMotion = effective ? 'true' : 'false';
}

controller.store.subscribe((state, prev) => {
  applyMotionFlag();
  renderScreen();
  // screen이 바뀌지 않아도 프로필 유무로 한 번 더 확인한다
  void state;
  void prev;
});
motionQuery.addEventListener('change', applyMotionFlag);
applyMotionFlag();
renderScreen();

// ---------- 첫 사용자 동작에서 오디오 잠금 해제 + 저장된 배경음 시작 ----------
function startSavedSound(): void {
  window.removeEventListener('pointerdown', startSavedSound, true);
  window.removeEventListener('keydown', startSavedSound, true);
  const { settings } = controller.store.getState();
  audio.unlock();
  if (settings.soundId !== 'none') audio.setBackground(settings.soundId, settings.volume);
}
window.addEventListener('pointerdown', startSavedSound, true);
window.addEventListener('keydown', startSavedSound, true);

// ---------- 타이머 틱과 탭 표시 ----------
window.setInterval(() => controller.tick(), 250);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    audio.pauseBackground();
  } else {
    audio.resumeBackground();
    controller.tick();
    applyMotionFlag();
  }
});
window.addEventListener('focus', () => controller.tick());

// ---------- 사운드 백그라운드 워밍 (첫 유휴 시간) ----------
function warmSounds(): void {
  const base = import.meta.env.BASE_URL || '/';
  for (const name of ['rain', 'library', 'fire']) {
    void fetch(`${base.replace(/\/?$/, '/')}sounds/${name}.mp3`).catch(() => undefined);
  }
}
const requestIdle = (
  window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  }
).requestIdleCallback;
if (typeof requestIdle === 'function') {
  requestIdle(() => warmSounds(), { timeout: 7000 });
} else {
  window.setTimeout(warmSounds, 4500);
}

// ---------- PWA ----------
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      controller.showToast('새 버전이 준비됐어요.', '새로고침', () => {
        void updateSW(true);
      });
    },
    onOfflineReady() {
      controller.showToast('이제 인터넷이 없어도 모각실을 열 수 있어요.');
    },
  });
}
