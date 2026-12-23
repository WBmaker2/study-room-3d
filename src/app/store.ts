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

export type AppState = {
  profile: Profile | null;
  settings: TimerSettings;
  sessions: Session[];
  active: ActiveTimer | null;
  garden: Garden;
  goal: Goal | null;
  room: RoomUiState | null;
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
