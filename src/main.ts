import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { bootstrap } from './app/bootstrap';
import { createController, type AppController } from './app/controller';
import { roomManager } from './app/room';
import { installDiagnostics } from './app/diagnostics';
import { showCompletionNotification } from './app/notify';
import { createKeyValueStore, type StorageLike } from './app/storage';
import { setupWakeLock } from './app/wake-lock';
import { detectWebGL } from './app/webgl';
import { createAudioEngine } from './audio/engine';
import { SOUND_FILES } from './audio/sounds';
import { initGlobalShortcuts } from './ui/command-palette';
import { mountClassroom } from './ui/classroom';
import { setupInstallPrompt } from './ui/install';
import { mountOnboarding } from './ui/onboarding';
import { mountToasts } from './ui/toast';

installDiagnostics();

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
controller = createController({
  kv,
  boot,
  audio,
  announce,
  notify: (title, body, tag) => {
    void showCompletionNotification(title, body, tag);
  },
});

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
  document.documentElement.dataset.screen = desired;
  unmountScreen =
    desired === 'classroom'
      ? mountClassroom(screenRoot as HTMLElement, controller)
      : mountOnboarding(screenRoot as HTMLElement, controller);
  window.scrollTo(0, 0);
}

// ---------- 표시 설정: 모션 줄이기·테마·고대비·글자 크기 ----------
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

function applyDisplayPrefs(): void {
  const settings = controller.store.getState().settings;
  const effectiveMotion = motionQuery.matches || settings.reducedMotion;
  document.documentElement.dataset.reducedMotion = effectiveMotion ? 'true' : 'false';
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.contrast = settings.highContrast ? 'high' : 'normal';
  document.documentElement.dataset.font = settings.fontScale;
  themeColorMeta?.setAttribute('content', dark ? '#1c2118' : '#606C38');
}

controller.store.subscribe((state, prev) => {
  if (state.settings !== prev.settings) applyDisplayPrefs();
  renderScreen();
});
motionQuery.addEventListener('change', applyDisplayPrefs);
darkQuery.addEventListener('change', applyDisplayPrefs);
applyDisplayPrefs();
renderScreen();

// ---------- 알림·화면 켜짐·전역 단축키 ----------
setupWakeLock(controller.store);
initGlobalShortcuts(controller);
setupInstallPrompt();
roomManager.init(controller);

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
    applyDisplayPrefs();
  }
});
window.addEventListener('focus', () => controller.tick());

// ---------- 사운드 백그라운드 워밍 (첫 유휴 시간) ----------
function warmSounds(): void {
  const base = import.meta.env.BASE_URL || '/';
  for (const path of Object.values(SOUND_FILES)) {
    void fetch(`${base.replace(/\/?$/, '/')}${path}`).catch(() => undefined);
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
