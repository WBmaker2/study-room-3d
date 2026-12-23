import type { AudioEngine } from '../audio/engine';
import { buildVirtualPeers } from '../data/virtual-peers';
import type { BackupData } from './backup';
import { writeBackupToStorage } from './backup';
import { recomputeGarden } from '../domain/garden';
import { validateNickname, type NicknameResult } from '../domain/nickname';
import { allSeatIds, isValidSeatId, seatLabel } from '../domain/seats';
import {
  breakFinishedIfDue,
  endManually,
  finishIfDue,
  localDate,
  pause as pauseTimerState,
  resume as resumeTimerState,
  startBreak as beginBreak,
  startFocus as beginFocus,
} from '../domain/timer';
import type {
  AccessoryId,
  ActiveTimer,
  Goal,
  Profile,
  SoundId,
  TimerSettings,
  ViewMode,
} from '../domain/types';
import { AVATAR_COLORS, LAMP_COLORS } from '../domain/types';
import {
  clearAllData,
  normalizeGoalText,
  sanitizeProfile,
  sanitizeSettings,
  saveActive,
  saveGoal,
  saveProfile,
  saveSettings,
  type KeyValueStore,
} from './storage';
import { commitSession } from './bootstrap';
import { createInitialState, createStore, emptyState, type Store, type ToastState } from './store';

export type NewProfileInput = {
  nickname: string;
  avatarColor: string;
  lampColor: string;
  accessory?: AccessoryId;
  viewMode: ViewMode;
};

export type AppController = {
  store: Store;
  createProfile(input: NewProfileInput): NicknameResult;
  chooseSeat(seatId: string): void;
  updateProfile(patch: Partial<Profile>): void;
  updateSettings(patch: Partial<TimerSettings>): void;
  setGoal(text: string): void;
  importBackup(data: BackupData): void;
  previewSound(soundId: SoundId, volume: number): void;
  stopPreview(): void;
  startFocus(): void;
  pauseTimer(): void;
  resumeTimer(): void;
  confirmEndFocus(): void;
  startBreak(minutes: number): void;
  acceptCompletionBreak(): void;
  dismissCompletion(): void;
  skipBreak(): void;
  tick(): void;
  setViewMode(mode: ViewMode): void;
  reportWebglUnsupported(): void;
  reportContextLost(): void;
  resetAll(): void;
  dismissRecovery(): void;
  showToast(message: string, actionLabel?: string, onAction?: () => void): void;
  dismissToast(id: number): void;
  announce(message: string): void;
};

export type ControllerDeps = {
  kv: KeyValueStore;
  boot: ReturnType<typeof import('./bootstrap').bootstrap>;
  audio: AudioEngine;
  announce: (message: string) => void;
  notify?: (title: string, body: string, tag?: string) => void;
};

/** 오늘 아직 목표가 없거나 날짜가 지났으면 null */
export function currentGoal(goal: Goal | null, now: number): Goal | null {
  if (!goal) return null;
  return goal.date === localDate(now) ? goal : null;
}

/** 내 좌석이 없을 때 연습 친구 좌석을 피해 첫 빈 자리를 고른다 (하루 동안 고정) */
export function autoSeatId(now: number): string | null {
  const virtualSeats = new Set(buildVirtualPeers(now, null).map((p) => p.seatId));
  return allSeatIds().find((id) => !virtualSeats.has(id)) ?? null;
}

export function createController(deps: ControllerDeps): AppController {
  const { kv, boot, audio } = deps;
  const store = createStore(createInitialState(boot));
  let toastSeq = 0;
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  const announce = (message: string) => deps.announce(message);

  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

  const toast = (message: string, actionLabel?: string, onAction?: () => void): ToastState => {
    toastSeq += 1;
    return { id: toastSeq, message, actionLabel, onAction };
  };

  if (!boot.storagePersistent) {
    store.setState({
      toast: toast(
        '이 브라우저에서는 기록이 임시로만 유지돼요. 창을 닫으면 사라져요.',
      ),
    });
  }

  const showToast = (message: string, actionLabel?: string, onAction?: () => void) => {
    store.setState({ toast: toast(message, actionLabel, onAction) });
  };

  const persistActive = (active: ActiveTimer | null) => {
    saveActive(kv, active);
  };

  const clearPreviewTimer = () => {
    if (previewTimer !== null) {
      clearTimeout(previewTimer);
      previewTimer = null;
    }
  };

  const finishBreak = () => {
    persistActive(null);
    store.setState({
      active: null,
      toast: toast('휴식이 끝났어요. 다시 집중해 볼까요?'),
    });
    audio.playChime('breakDone');
    if (store.getState().settings.notifications) {
      deps.notify?.('휴식 완료', '휴식이 끝났어요. 다시 집중해 볼까요?', 'break-done');
    }
    announce('휴식이 끝났어요. 다시 집중해 볼까요?');
  };

  const controller: AppController = {
    store,
    announce,

    createProfile(input) {
      const result = validateNickname(input.nickname);
      if (!result.ok) return result;
      const state = store.getState();
      const avatarColor = (AVATAR_COLORS as readonly string[]).includes(input.avatarColor)
        ? input.avatarColor
        : AVATAR_COLORS[0];
      const lampColor = (LAMP_COLORS as readonly string[]).includes(input.lampColor)
        ? input.lampColor
        : LAMP_COLORS[0];
      const viewMode: ViewMode =
        input.viewMode === '2d' || state.webglIssue === 'unsupported' ? '2d' : '3d';
      const now = Date.now();
      const profile: Profile = {
        nickname: result.value,
        avatarColor,
        lampColor,
        accessory: input.accessory === 1 || input.accessory === 2 ? input.accessory : 0,
        seatId: autoSeatId(now),
        viewMode,
      };
      saveProfile(kv, profile);
      audio.unlock();
      store.setState({ profile, screen: 'classroom' });
      announce('프로필을 만들었어요. 자리를 정해 두었으니 바로 집중을 시작할 수 있어요.');
      return { ok: true, value: result.value };
    },

    chooseSeat(seatId) {
      if (!isValidSeatId(seatId)) return;
      const state = store.getState();
      if (!state.profile) return;
      if (state.room && seatId !== state.profile.seatId) {
        showToast('방에 있는 동안에는 자리를 바꿀 수 없어요. 방에서 나간 뒤 옮겨 주세요.');
        return;
      }
      const next: Profile = { ...state.profile, seatId };
      saveProfile(kv, next);
      store.setState({ profile: next });
      announce(`${seatLabel(seatId)} 자리에 앉았어요.`);
    },

    updateProfile(patch) {
      const state = store.getState();
      if (!state.profile) return;
      if (patch.viewMode === '3d' && state.webglIssue === 'unsupported') {
        showToast('이 기기에서는 3D 보기를 지원하지 않아요.');
        return;
      }
      const merged = { ...state.profile, ...patch };
      const clean = sanitizeProfile(merged);
      if (!clean) return;
      saveProfile(kv, clean);
      store.setState({ profile: clean });
    },

    updateSettings(patch) {
      const state = store.getState();
      clearPreviewTimer();
      const next = sanitizeSettings({ ...state.settings, ...patch });
      saveSettings(kv, next);
      audio.unlock();
      store.setState({ settings: next });
      if (next.soundId !== 'none' || state.settings.soundId !== 'none') {
        audio.setBackground(next.soundId, next.volume);
      }
    },

    setGoal(text) {
      const now = Date.now();
      const clean = normalizeGoalText(text);
      if (clean.length === 0) {
        saveGoal(kv, null);
        store.setState({ goal: null });
        announce('오늘의 목표를 지웠어요.');
        return;
      }
      const goal: Goal = { date: localDate(now), text: clean };
      saveGoal(kv, goal);
      store.setState({ goal });
      showToast('오늘의 목표를 칠판에 적었어요.');
      announce(`오늘의 목표를 적었어요. ${clean}`);
    },

    importBackup(data) {
      clearPreviewTimer();
      writeBackupToStorage(kv, data);
      audio.stopAll();
      const sessions = data.sessions;
      const garden = recomputeGarden(sessions);
      const screen = data.profile ? 'classroom' : 'onboarding';
      store.setState({
        profile: data.profile,
        settings: sanitizeSettings(data.settings),
        sessions,
        active: data.active,
        garden,
        goal: data.goal,
        screen,
        recovery: null,
        completion: null,
        toast: toast('기록을 불러왔어요.'),
      });
      announce('저장한 기록을 불러왔어요.');
    },

    previewSound(soundId, volume) {
      clearPreviewTimer();
      audio.unlock();
      const vol = clamp(volume, 0, 1);
      audio.setBackground(soundId, vol);
      previewTimer = setTimeout(() => {
        previewTimer = null;
        const s = store.getState().settings;
        audio.setBackground(s.soundId, s.volume);
      }, 3200);
    },

    stopPreview() {
      if (previewTimer === null) return;
      clearPreviewTimer();
      const s = store.getState().settings;
      audio.setBackground(s.soundId, s.volume);
    },

    startFocus() {
      const state = store.getState();
      if (!state.profile?.seatId) {
        showToast('먼저 앉을 자리를 골라 주세요.');
        return;
      }
      if (state.active) return;
      const plannedMin = Math.round(clamp(state.settings.focusMin, 5, 90));
      const active = beginFocus(Date.now(), plannedMin);
      persistActive(active);
      audio.unlock();
      store.setState({ active, completion: null });
      announce(`${plannedMin}분 집중을 시작했어요.`);
    },

    pauseTimer() {
      const state = store.getState();
      if (!state.active) return;
      const next = pauseTimerState(state.active, Date.now());
      if (next === state.active) return;
      persistActive(next);
      store.setState({ active: next });
      announce('일시정지했어요.');
    },

    resumeTimer() {
      const state = store.getState();
      if (!state.active) return;
      const next = resumeTimerState(state.active, Date.now());
      if (next === state.active) return;
      persistActive(next);
      audio.unlock();
      store.setState({ active: next });
      announce('다시 시작했어요.');
    },

    confirmEndFocus() {
      const state = store.getState();
      const active = state.active;
      if (!active || (active.state !== 'focusing' && active.state !== 'paused')) return;
      const now = Date.now();
      const session = endManually(active, now);
      persistActive(null);
      if (!session) {
        store.setState({
          active: null,
          toast: toast('50%를 채우지 못해 기록하지 않았어요.'),
        });
        announce('50%를 채우지 못해 기록하지 않았어요.');
        return;
      }
      const result = commitSession(kv, state.sessions, session);
      const message = `${session.focusMin}분 집중을 기록했어요.`;
      store.setState({
        active: null,
        sessions: result.sessions,
        garden: result.garden,
        toast: toast(message),
      });
      announce(message);
    },

    startBreak(minutes) {
      const state = store.getState();
      if (state.active) return;
      const planned = Math.round(clamp(minutes, 1, 30));
      const active = beginBreak(Date.now(), planned);
      persistActive(active);
      audio.unlock();
      store.setState({ active, completion: null });
      announce(`${planned}분 휴식을 시작했어요.`);
    },

    acceptCompletionBreak() {
      const state = store.getState();
      if (!state.completion || state.active) return;
      controller.startBreak(state.completion.breakMin);
    },

    dismissCompletion() {
      store.setState({ completion: null });
    },

    skipBreak() {
      const state = store.getState();
      if (!state.active || (state.active.state !== 'break' && state.active.state !== 'breakPaused')) {
        return;
      }
      persistActive(null);
      store.setState({
        active: null,
        toast: toast('휴식을 마쳤어요. 준비되면 다시 집중해 볼까요?'),
      });
      announce('휴식을 마쳤어요.');
    },

    tick() {
      const state = store.getState();
      const active = state.active;
      if (!active) return;
      const now = Date.now();
      if (active.state === 'focusing') {
        const session = finishIfDue(active, now);
        if (!session) return;
        const result = commitSession(kv, state.sessions, session);
        persistActive(null);
        store.setState({
          active: null,
          sessions: result.sessions,
          garden: result.garden,
          completion: {
            plannedMin: active.plannedMin,
            focusMin: session.focusMin,
            breakMin: state.settings.breakMin,
          },
        });
        audio.playChime('focusDone');
        audio.duckBackground?.(1200);
        if (state.settings.notifications) {
          deps.notify?.(
            '집중 완료!',
            `${active.plannedMin}분 집중을 마쳤어요. ${state.settings.breakMin}분 쉬어 갈까요?`,
            'focus-done',
          );
        }
        announce(`${active.plannedMin}분 집중을 마쳤어요. 오늘 기록에 더했어요.`);
        return;
      }
      if (active.state === 'break') {
        if (!breakFinishedIfDue(active, now)) return;
        finishBreak();
      }
    },

    setViewMode(mode) {
      const state = store.getState();
      if (mode === '3d' && state.webglIssue === 'unsupported') {
        showToast('이 기기에서는 3D 보기를 지원하지 않아요.');
        return;
      }
      controller.updateProfile({ viewMode: mode });
    },

    reportWebglUnsupported() {
      const state = store.getState();
      const message = '이 기기에서는 3D 보기를 지원하지 않아 2D 보기로 보여드려요.';
      store.setState({ webglIssue: 'unsupported' });
      if (state.profile && state.profile.viewMode !== '2d') {
        const next = { ...state.profile, viewMode: '2d' as const };
        saveProfile(kv, next);
        store.setState({ profile: next });
      }
      if (state.profile) showToast(message);
      announce(message);
    },

    reportContextLost() {
      const state = store.getState();
      const message = '3D 화면을 유지할 수 없어 2D 보기로 전환했어요.';
      store.setState({ webglIssue: 'context-lost' });
      if (state.profile && state.profile.viewMode === '3d') {
        const next = { ...state.profile, viewMode: '2d' as const };
        saveProfile(kv, next);
        store.setState({ profile: next });
      }
      showToast(message);
      announce(message);
    },

    resetAll() {
      const prev = store.getState();
      clearPreviewTimer();
      clearAllData(kv);
      audio.stopAll();
      const fresh = emptyState();
      store.setState({
        ...fresh,
        webglIssue: prev.webglIssue,
        storagePersistent: prev.storagePersistent,
        toast: toast('모든 기록과 프로필을 지웠어요.'),
      });
      announce('모든 기록과 프로필을 지웠어요.');
    },

    dismissRecovery() {
      store.setState({ recovery: null });
    },

    showToast,
    dismissToast(id) {
      const state = store.getState();
      if (state.toast?.id === id) store.setState({ toast: null });
    },
  };

  return controller;
}
