import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBackup } from '../../src/app/backup';
import { bootstrap } from '../../src/app/bootstrap';
import { autoSeatId, createController, currentGoal } from '../../src/app/controller';
import {
  createKeyValueStore,
  loadGoal,
  loadProfile,
  loadSessions,
  loadSettings,
  STORAGE_KEYS,
  type StorageLike,
} from '../../src/app/storage';
import type { AudioEngine } from '../../src/audio/engine';
import { buildVirtualPeers } from '../../src/data/virtual-peers';
import { DEFAULT_SETTINGS, type Profile, type Session } from '../../src/domain/types';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const T0 = new Date(2026, 11, 23, 10, 0, 0).getTime();
const MIN = 60_000;

function setup(now = T0) {
  const fake = new FakeStorage();
  const kv = createKeyValueStore([fake]);
  const boot = bootstrap(kv, now);
  const audio: AudioEngine = {
    unlock: vi.fn(),
    playChime: vi.fn(),
    setBackground: vi.fn(),
    setVolume: vi.fn(),
    pauseBackground: vi.fn(),
    resumeBackground: vi.fn(),
    duckBackground: vi.fn(),
    stopAll: vi.fn(),
  };
  const announce = vi.fn();
  const notify = vi.fn();
  const controller = createController({ kv, boot, audio, announce, notify });
  return { controller, kv, fake, audio, announce, notify };
}

function withProfile(controller: ReturnType<typeof setup>['controller']): Profile {
  const result = controller.createProfile({
    nickname: '초록고래',
    avatarColor: '#3b82f6',
    lampColor: '#fbbf24',
    viewMode: '2d',
  });
  if (!result.ok) throw new Error('profile failed');
  const profile = controller.store.getState().profile;
  if (!profile) throw new Error('profile missing');
  return profile;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('controller v2: 온보딩 자동 좌석', () => {
  it('프로필을 만들면 연습 친구가 없는 빈 자리로 자동 배정된다', () => {
    vi.setSystemTime(T0);
    const { controller, kv } = setup();
    const result = controller.createProfile({
      nickname: '  초록고래 ',
      avatarColor: '#22c55e',
      lampColor: '#6ee7b7',
      accessory: 2,
      viewMode: '2d',
    });
    expect(result).toEqual({ ok: true, value: '초록고래' });
    const profile = controller.store.getState().profile;
    expect(profile?.seatId).toBe(autoSeatId(T0));
    expect(profile?.accessory).toBe(2);
    const virtualSeats = buildVirtualPeers(T0, null).map((p) => p.seatId);
    expect(virtualSeats).not.toContain(profile?.seatId);
    expect(controller.store.getState().screen).toBe('classroom');
    expect(loadProfile(kv)?.nickname).toBe('초록고래');
  });

  it('잘못된 닉네임이면 프로필을 만들지 않는다', () => {
    const { controller } = setup();
    const result = controller.createProfile({
      nickname: '가',
      avatarColor: '#22c55e',
      lampColor: '#6ee7b7',
      viewMode: '2d',
    });
    expect(result.ok).toBe(false);
    expect(controller.store.getState().profile).toBeNull();
  });

  it('자리를 옮기면 저장된 프로필의 좌석이 바뀐다', () => {
    const { controller, kv } = setup();
    withProfile(controller);
    const first = controller.store.getState().profile?.seatId;
    const another = ['r3c5', 'r0c0', 'r1c2'].find((id) => id !== first) ?? 'r3c5';
    controller.chooseSeat(another);
    expect(controller.store.getState().profile?.seatId).toBe(another);
    expect(loadProfile(kv)?.seatId).toBe(another);
    controller.chooseSeat('r9c9');
    expect(controller.store.getState().profile?.seatId).toBe(another);
  });
});

describe('controller v2: 타이머·알림', () => {
  it('집중이 끝나면 세션·화분·완료 카드가 되고 알림은 설정이 켜졌을 때만 보낸다', () => {
    const { controller, kv, audio, notify } = setup();
    withProfile(controller);
    controller.startFocus();
    expect(controller.store.getState().active?.state).toBe('focusing');
    vi.setSystemTime(T0 + 25 * MIN);
    controller.tick();

    const state = controller.store.getState();
    expect(state.active).toBeNull();
    expect(state.sessions).toHaveLength(1);
    expect(state.completion).toEqual({ plannedMin: 25, focusMin: 25, breakMin: 5 });
    expect(state.garden).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
    expect(loadSessions(kv)).toHaveLength(1);
    expect(audio.playChime).toHaveBeenCalledWith('focusDone');
    expect(audio.duckBackground).toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();

    // 알림을 켜면 완료 알림을 보낸다
    controller.dismissCompletion();
    controller.updateSettings({ notifications: true });
    controller.startFocus();
    vi.setSystemTime(T0 + 25 * MIN + 25 * MIN);
    controller.tick();
    expect(notify).toHaveBeenCalledWith('집중 완료!', expect.stringContaining('25분 집중'), 'focus-done');
  });

  it('일시정지 중 흐른 시간은 집중 시간에 들어가지 않는다', () => {
    const { controller } = setup();
    withProfile(controller);
    controller.startFocus();
    vi.setSystemTime(T0 + 5 * MIN);
    controller.pauseTimer();
    expect(controller.store.getState().active?.state).toBe('paused');
    vi.setSystemTime(T0 + 60 * MIN); // 55분 방치(일시정지)
    controller.resumeTimer();
    const resumed = controller.store.getState().active;
    expect(resumed?.state).toBe('focusing');
    expect(resumed?.endsAt).toBe(T0 + 60 * MIN + 20 * MIN);
    controller.tick();
    expect(controller.store.getState().sessions).toHaveLength(0);
    vi.setSystemTime(T0 + 80 * MIN);
    controller.tick();
    const session = controller.store.getState().sessions[0];
    expect(session?.focusMin).toBe(25);
    expect(session?.endedAt).toBe(T0 + 80 * MIN);
  });

  it('휴식이 끝나면 세션 없이 차임을 내고 알림을 보낸다', () => {
    const { controller, audio, notify } = setup();
    withProfile(controller);
    controller.updateSettings({ notifications: true });
    controller.startBreak(5);
    vi.setSystemTime(T0 + 5 * MIN);
    controller.tick();
    const state = controller.store.getState();
    expect(state.active).toBeNull();
    expect(state.sessions).toHaveLength(0);
    expect(audio.playChime).toHaveBeenCalledWith('breakDone');
    expect(notify).toHaveBeenCalledWith('휴식 완료', expect.any(String), 'break-done');
  });

  it('수동 종료는 50% 이상만 기록하고 미만은 기록하지 않는다', () => {
    const { controller } = setup();
    withProfile(controller);
    controller.startFocus();
    vi.setSystemTime(T0 + 13 * MIN);
    controller.confirmEndFocus();
    let sessions = controller.store.getState().sessions;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ completed: false, focusMin: 13 });

    vi.setSystemTime(T0 + 20 * MIN);
    controller.startFocus();
    vi.setSystemTime(T0 + 24 * MIN);
    controller.confirmEndFocus();
    sessions = controller.store.getState().sessions;
    expect(sessions).toHaveLength(1);
    expect(controller.store.getState().toast?.message).toContain('기록하지 않았어요');
  });
});

describe('controller v2: 오늘의 목표', () => {
  it('목표를 저장하고 같은 날에만 보여 주며 비우면 지운다', () => {
    const { controller, kv } = setup();
    withProfile(controller);
    controller.setGoal('  수학\u0007 오답 노트  ');
    const goal = controller.store.getState().goal;
    expect(goal).toEqual({ date: '2026-12-23', text: '수학 오답 노트' });
    expect(loadGoal(kv)?.text).toBe('수학 오답 노트');
    expect(currentGoal(goal, T0 + 3 * 60 * MIN)?.text).toBe('수학 오답 노트');
    expect(currentGoal(goal, T0 + 24 * 60 * MIN)).toBeNull();

    controller.setGoal('   ');
    expect(controller.store.getState().goal).toBeNull();
    expect(loadGoal(kv)).toBeNull();
    expect(kv.get(STORAGE_KEYS.goal)).toBeNull();
  });
});

describe('controller v2: 설정·미리듣기·백업', () => {
  it('새 설정을 저장하고 소리 미리듣기는 3.2초 뒤 저장된 소리로 돌아온다', () => {
    const { controller, kv, audio } = setup();
    withProfile(controller);
    controller.updateSettings({
      theme: 'dark',
      highContrast: true,
      fontScale: 'large',
      weeklyGoalBlocks: 15,
      roomTheme: 'sunset',
      soundId: 'rain',
      volume: 0.4,
    });
    expect(loadSettings(kv)).toMatchObject({
      theme: 'dark',
      highContrast: true,
      fontScale: 'large',
      weeklyGoalBlocks: 15,
      roomTheme: 'sunset',
      soundId: 'rain',
      volume: 0.4,
    });
    expect(audio.setBackground).toHaveBeenLastCalledWith('rain', 0.4);

    (audio.setBackground as ReturnType<typeof vi.fn>).mockClear();
    controller.previewSound('cafe', 0.2);
    expect(audio.setBackground).toHaveBeenCalledWith('cafe', 0.2);
    vi.advanceTimersByTime(3300);
    expect(audio.setBackground).toHaveBeenLastCalledWith('rain', 0.4);
  });

  it('백업을 불러오면 프로필·세션·설정이 덮어써지고 화분이 다시 계산된다', () => {
    const { controller, kv } = setup();
    const session: Session = {
      id: 's_import_1',
      date: '2026-12-22',
      startedAt: T0 - 24 * 60 * MIN,
      endedAt: T0 - 24 * 60 * MIN + 25 * MIN,
      plannedMin: 25,
      focusMin: 25,
      completed: true,
      mode: 'focus',
    };
    const data = buildBackup(
      {
        profile: {
          nickname: '가져온학생',
          avatarColor: '#8b5cf6',
          lampColor: '#fb7185',
          accessory: 1,
          seatId: 'r2c3',
          viewMode: '2d',
        },
        settings: { ...DEFAULT_SETTINGS, focusMin: 40, weeklyGoalBlocks: 20 },
        sessions: [session],
        active: null,
        goal: { date: '2026-12-23', text: '영어 단어 30개' },
      },
      T0,
    );
    controller.importBackup(data);
    const state = controller.store.getState();
    expect(state.profile?.nickname).toBe('가져온학생');
    expect(state.profile?.accessory).toBe(1);
    expect(state.settings.focusMin).toBe(40);
    expect(state.sessions).toHaveLength(1);
    expect(state.garden).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
    expect(state.goal?.text).toBe('영어 단어 30개');
    expect(state.screen).toBe('classroom');
    expect(loadProfile(kv)?.nickname).toBe('가져온학생');
    expect(loadSettings(kv).focusMin).toBe(40);
  });

  it('데이터를 초기화하면 목표·설정·프로필이 모두 비고 온보딩으로 돌아간다', () => {
    const { controller, kv, audio } = setup();
    withProfile(controller);
    controller.setGoal('독서 30분');
    controller.updateSettings({ theme: 'dark' });
    controller.resetAll();
    expect(controller.store.getState().profile).toBeNull();
    expect(controller.store.getState().goal).toBeNull();
    expect(controller.store.getState().settings.theme).toBe('system');
    expect(controller.store.getState().screen).toBe('onboarding');
    expect(controller.store.getState().sessions).toEqual([]);
    expect(kv.get(STORAGE_KEYS.profile)).toBeNull();
    expect(kv.get(STORAGE_KEYS.goal)).toBeNull();
    expect(audio.stopAll).toHaveBeenCalled();
  });
});
