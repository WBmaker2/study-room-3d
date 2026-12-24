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
import { isRealtimeConfigured } from './realtime/config';
import { isValidRoomCode, normalizeRoomCode } from './realtime/code';
import { initGlobalShortcuts } from './ui/command-palette';
import { mountClassroom } from './ui/classroom';
import { mountGuestChecking, mountGuestError } from './ui/guest-notice';
import { setupInstallPrompt } from './ui/install';
import { mountLoginGate } from './ui/login-gate';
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

function readRoomParam(): { present: boolean; code: string | null } {
  try {
    const raw = new URLSearchParams(window.location.search).get('room');
    if (raw === null) return { present: false, code: null };
    const normalized = normalizeRoomCode(raw);
    return { present: true, code: isValidRoomCode(normalized) ? normalized : null };
  } catch {
    return { present: false, code: null };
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
let appStarted = false;
let currentScreen: ScreenName | null = null;
let unmountScreen: (() => void) | null = null;

function renderScreen(): void {
  if (!appStarted) return;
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

// ---------- 첫 사용자 동작에서 오디오 잠금 해제 + 저장된 배경음 시작 ----------
function startSavedSound(): void {
  window.removeEventListener('pointerdown', startSavedSound, true);
  window.removeEventListener('keydown', startSavedSound, true);
  const { settings } = controller.store.getState();
  audio.unlock();
  if (settings.soundId !== 'none') audio.setBackground(settings.soundId, settings.volume);
}

// ---------- 사운드 백그라운드 워밍 (첫 유휴 시간) ----------
function warmSounds(): void {
  const base = import.meta.env.BASE_URL || '/';
  for (const path of Object.values(SOUND_FILES)) {
    void fetch(`${base.replace(/\/?$/, '/')}${path}`).catch(() => undefined);
  }
}

/** 교사 승인(또는 로컬·학생 모드)이 끝난 뒤 자습실 기능을 켠다. */
function startApp(): void {
  if (appStarted) return;
  appStarted = true;
  setupWakeLock(controller.store);
  initGlobalShortcuts(controller);
  setupInstallPrompt();
  roomManager.init(controller);

  window.addEventListener('pointerdown', startSavedSound, true);
  window.addEventListener('keydown', startSavedSound, true);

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
}

// ---------- 입장 경로 ----------
// Firebase가 설정된 배포:
// - 방 코드 링크(?room=CODE)로 온 학생은 학생 모드로 바로 입장(익명 인증)
// - 그 외에는 관리자가 등록한 Google 계정의 교사만 교사 로그인 후 이용
const firebaseConfigured = isRealtimeConfigured();
const roomParam = readRoomParam();

if (!firebaseConfigured) {
  // Firebase 설정이 없는 빌드는 기존처럼 로컬 모드로 동작한다.
  startApp();
  renderScreen();
} else if (!roomParam.present) {
  mountLoginGate(screenRoot, {
    onApproved(account) {
      controller.store.setState({
        access: { mode: 'teacher', email: account.email, isAdmin: account.isAdmin },
      });
      startApp();
      renderScreen();
    },
  });
} else if (!roomParam.code) {
  mountGuestError(screenRoot, {
    title: '방 코드를 확인해 주세요',
    message: '방 링크의 6자리 코드가 올바르지 않아요. 선생님이 공유한 링크를 다시 확인해 주세요.',
    canRetry: false,
  });
} else {
  // 학생은 실제로 열려 있는 방 링크로만 학생 모드에 들어갈 수 있다.
  const guestCode = roomParam.code;
  mountGuestChecking(screenRoot);
  void import('./realtime/guest-entry')
    .then((mod) => mod.verifyGuestRoom(guestCode))
    .then((result) => {
      if (result.ok) {
        controller.store.setState({ access: { mode: 'guest', email: null, isAdmin: false } });
        startApp();
        renderScreen();
        return;
      }
      if (result.reason === 'locked') {
        mountGuestError(screenRoot, {
          title: '방이 잠겨 있어요',
          message: '선생님이 방을 잠갔어요. 방이 다시 열리면 들어올 수 있어요.',
          canRetry: true,
        });
      } else if (result.reason === 'not-found') {
        mountGuestError(screenRoot, {
          title: '방을 찾지 못했어요',
          message: '방이 닫혔거나 주소가 달라요. 선생님이 공유한 방 링크를 다시 확인해 주세요.',
          canRetry: false,
        });
      } else {
        mountGuestError(screenRoot, {
          title: '방에 연결하지 못했어요',
          message: '네트워크 연결을 확인하고 다시 시도해 주세요.',
          canRetry: true,
        });
      }
    })
    .catch(() => {
      mountGuestError(screenRoot, {
        title: '방에 연결하지 못했어요',
        message: '잠시 후 다시 시도해 주세요.',
        canRetry: true,
      });
    });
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
