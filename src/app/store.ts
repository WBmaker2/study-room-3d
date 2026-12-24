import type { ActiveTimer, Garden, Goal, Profile, Session, TimerSettings } from '../domain/types';
import type { RoomUiState } from '../realtime/types';
import { DEFAULT_SETTINGS } from '../domain/types';
import type { BootstrapResult, Recovery } from './bootstrap';

export type ToastState = {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

export type CompletionState = {
  plannedMin: number;
  focusMin: number;
  breakMin: number;
};

export type WebglIssue = 'unsupported' | 'context-lost';

/**
 * 이 화면을 쓰는 사람의 자격.
 * - local: Firebase 설정이 없는 로컬 모드(기존과 같은 혼자 모드)
 * - teacher: 관리자가 등록한 Google 계정으로 로그인한 교사(또는 관리자)
 * - guest: 방 코드 링크(?room=CODE)로 들어온 학생 — 방 참여만 가능
 */
export type AccessMode = 'local' | 'teacher' | 'guest';

export type AccessState = {
  mode: AccessMode;
  email: string | null;
  isAdmin: boolean;
};

export const LOCAL_ACCESS: AccessState = { mode: 'local', email: null, isAdmin: false };

export type AppState = {
  profile: Profile | null;
  settings: TimerSettings;
  sessions: Session[];
  active: ActiveTimer | null;
  garden: Garden;
  goal: Goal | null;
  room: RoomUiState | null;
  access: AccessState;
  screen: 'onboarding' | 'classroom';
  storagePersistent: boolean;
  recovery: Recovery;
  completion: CompletionState | null;
  toast: ToastState | null;
  webglIssue: WebglIssue | null;
};

export function createInitialState(boot: BootstrapResult): AppState {
  return {
    profile: boot.profile,
    settings: boot.settings,
    sessions: boot.sessions,
    active: boot.active,
    garden: boot.garden,
    goal: boot.goal,
    room: null,
    access: { ...LOCAL_ACCESS },
    screen: boot.profile ? 'classroom' : 'onboarding',
    storagePersistent: boot.storagePersistent,
    recovery: boot.recovery,
    completion: null,
    toast: null,
    webglIssue: null,
  };
}

export function emptyState(): AppState {
  return {
    profile: null,
    settings: { ...DEFAULT_SETTINGS },
    sessions: [],
    active: null,
    garden: { totalFocusMin: 0, blocksCompleted: 0 },
    goal: null,
    room: null,
    access: { ...LOCAL_ACCESS },
    screen: 'onboarding',
    storagePersistent: true,
    recovery: null,
    completion: null,
    toast: null,
    webglIssue: null,
  };
}

export type Listener = (state: AppState, prev: AppState) => void;

export type Store = {
  getState(): AppState;
  setState(patch: Partial<AppState> | ((state: AppState) => Partial<AppState>)): void;
  subscribe(listener: Listener): () => void;
};

export function createStore(initial: AppState): Store {
  let state = initial;
  const listeners = new Set<Listener>();

  return {
    getState() {
      return state;
    },
    setState(patch) {
      const prev = state;
      const partial = typeof patch === 'function' ? patch(prev) : patch;
      state = { ...prev, ...partial };
      for (const listener of [...listeners]) listener(state, prev);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
