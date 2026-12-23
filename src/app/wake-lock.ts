import type { Store } from './store';

type WakeLockSentinelLike = {
  released: boolean;
  release(): Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
};

type WakeLockNavigator = Navigator & {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
};

export function wakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

/**
 * 설정에서 화면 꺼짐 방지를 켰을 때만, 타이머가 진행 중이고 탭이 보일 때 화면을 켜 둔다.
 * 미지원 브라우저·권한 거부·저전력 모드에서는 조용히 넘어간다.
 */
export function setupWakeLock(store: Store): () => void {
  const nav = navigator as WakeLockNavigator;
  if (!nav.wakeLock) return () => undefined;
  let sentinel: WakeLockSentinelLike | null = null;
  let disposed = false;

  const shouldHold = (): boolean => {
    const state = store.getState();
    return Boolean(state.settings.keepAwake && state.active) && !document.hidden;
  };

  const release = () => {
    if (!sentinel) return;
    const current = sentinel;
    sentinel = null;
    if (!current.released) void current.release().catch(() => undefined);
  };

  const sync = () => {
    if (disposed) return;
    if (!shouldHold()) {
      release();
      return;
    }
    if (sentinel) return;
    try {
      nav.wakeLock
        ?.request('screen')
        .then((next) => {
          if (disposed || !shouldHold()) {
            if (!next.released) void next.release().catch(() => undefined);
            return;
          }
          sentinel = next;
          next.addEventListener?.('release', () => {
            if (sentinel === next) sentinel = null;
          });
        })
        .catch(() => undefined);
    } catch {
      // 미지원 환경
    }
  };

  const unsubscribe = store.subscribe(sync);
  document.addEventListener('visibilitychange', sync);
  sync();

  return () => {
    disposed = true;
    unsubscribe();
    document.removeEventListener('visibilitychange', sync);
    release();
  };
}
