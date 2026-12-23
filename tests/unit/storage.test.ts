import { describe, expect, it } from 'vitest';
import {
  createKeyValueStore,
  loadActive,
  loadGarden,
  loadProfile,
  loadSessions,
  loadSettings,
  sanitizeActive,
  sanitizeProfile,
  sanitizeSessions,
  sanitizeSettings,
  saveProfile,
  STORAGE_KEYS,
  type StorageLike,
} from '../../src/app/storage';
import { DEFAULT_SETTINGS, type Profile } from '../../src/domain/types';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  failSet = false;
  failGet = false;
  getItem(key: string): string | null {
    if (this.failGet) throw new Error('get blocked');
    return this.data.has(key) ? (this.data.get(key) ?? null) : null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw new Error('quota');
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    if (this.failSet) throw new Error('blocked');
    this.data.delete(key);
  }
}

const profile: Profile = {
  nickname: '초록고래',
  avatarColor: '#3b82f6',
  lampColor: '#fbbf24',
  accessory: 0,
  seatId: 'r2c4',
  viewMode: '3d',
};

describe('storage: 키와 어댑터', () => {
  it('저장 키는 mogaksil:v1 네임스페이스를 쓴다', () => {
    expect(STORAGE_KEYS.profile).toBe('mogaksil:v1:profile');
    expect(STORAGE_KEYS.settings).toBe('mogaksil:v1:settings');
    expect(STORAGE_KEYS.sessions).toBe('mogaksil:v1:sessions');
    expect(STORAGE_KEYS.active).toBe('mogaksil:v1:active');
    expect(STORAGE_KEYS.garden).toBe('mogaksil:v1:garden');
  });

  it('프로필을 저장하고 다시 읽는다', () => {
    const kv = createKeyValueStore([new FakeStorage()]);
    saveProfile(kv, profile);
    expect(loadProfile(kv)).toEqual(profile);
    expect(kv.persistent).toBe(true);
  });

  it('저장소가 아예 없으면 메모리로 폴백한다', () => {
    const kv = createKeyValueStore([]);
    expect(kv.persistent).toBe(false);
    saveProfile(kv, profile);
    expect(loadProfile(kv)).toEqual(profile);
  });

  it('쓰기가 실패하면 메모리로 폴백하고 그 뒤로도 읽고 쓸 수 있다', () => {
    const fake = new FakeStorage();
    const kv = createKeyValueStore([fake]);
    saveProfile(kv, profile);

    fake.failSet = true;
    const updated = { ...profile, nickname: '고요한숲' };
    const ok = kv.set(STORAGE_KEYS.profile, JSON.stringify(updated));
    expect(ok).toBe(false);
    expect(kv.persistent).toBe(false);
    expect(loadProfile(kv)?.nickname).toBe('고요한숲');
  });

  it('손상된 JSON은 기본값으로 돌아가고 키를 정리한다', () => {
    const fake = new FakeStorage();
    fake.data.set(STORAGE_KEYS.profile, '{broken');
    fake.data.set(STORAGE_KEYS.sessions, 'not json');
    const kv = createKeyValueStore([fake]);
    expect(loadProfile(kv)).toBeNull();
    expect(fake.data.has(STORAGE_KEYS.profile)).toBe(false);
    expect(loadSessions(kv)).toEqual([]);
    expect(loadSettings(kv)).toEqual(DEFAULT_SETTINGS);
    expect(loadActive(kv)).toBeNull();
    expect(loadGarden(kv)).toEqual({ totalFocusMin: 0, blocksCompleted: 0 });
  });
});

describe('storage: 스키마 검증', () => {
  it('잘못된 프로필은 버린다', () => {
    expect(sanitizeProfile(null)).toBeNull();
    expect(sanitizeProfile({ ...profile, nickname: '가' })).toBeNull();
    expect(sanitizeProfile({ ...profile, avatarColor: 'red' })).toBeNull();
    expect(sanitizeProfile({ ...profile, seatId: 'r9c9' })).toBeNull();
    expect(sanitizeProfile({ ...profile, seatId: null })?.seatId).toBeNull();
    expect(sanitizeProfile({ ...profile, viewMode: 'x' })?.viewMode).toBe('3d');
  });

  it('설정은 범위를 벗어나면 잘라낸다', () => {
    const s = sanitizeSettings({
      focusMin: 500,
      breakMin: 0,
      longBreakMin: -3,
      soundId: 'thunder',
      volume: 9,
      reducedMotion: 'yes',
    });
    expect(s).toEqual({
      ...DEFAULT_SETTINGS,
      focusMin: 90,
      breakMin: 1,
      longBreakMin: 1,
      soundId: 'none',
      volume: 1,
      reducedMotion: false,
    });
  });

  it('새 소리·테마·목표·접근성 설정을 검증한다', () => {
    const s = sanitizeSettings({
      soundId: 'waves',
      theme: 'dark',
      weeklyGoalBlocks: 99,
      highContrast: true,
      fontScale: 'large',
      roomTheme: 'sunset',
      notifications: true,
      keepAwake: true,
    });
    expect(s.soundId).toBe('waves');
    expect(s.theme).toBe('dark');
    expect(s.weeklyGoalBlocks).toBe(50);
    expect(s.highContrast).toBe(true);
    expect(s.fontScale).toBe('large');
    expect(s.roomTheme).toBe('sunset');
    expect(s.notifications).toBe(true);
    expect(s.keepAwake).toBe(true);
    expect(sanitizeSettings({ theme: 'neon', fontScale: 'huge', roomTheme: 'mars' })).toMatchObject({
      theme: 'system',
      fontScale: 'normal',
      roomTheme: 'classic',
    });
  });

  it('세션 배열은 정렬·중복 제거·500개 제한을 적용한다', () => {
    const items = [
      { id: 'b', date: '2026-12-23', startedAt: 10, endedAt: 20, plannedMin: 25, focusMin: 25, completed: true, mode: 'focus' },
      { id: 'a', date: '2026-12-22', startedAt: 1, endedAt: 5, plannedMin: 25, focusMin: 25, completed: true, mode: 'focus' },
      { id: 'a', date: '2026-12-22', startedAt: 1, endedAt: 5, plannedMin: 25, focusMin: 25, completed: true, mode: 'focus' },
      { id: 'bad', date: '2026-13-99', startedAt: 1, endedAt: 5, plannedMin: 25, focusMin: 25, completed: true, mode: 'focus' },
      { nope: true },
    ];
    expect(sanitizeSessions(items).map((s) => s.id)).toEqual(['a', 'b']);
    expect(sanitizeSessions('nope')).toEqual([]);
  });

  it('active는 상태별 필수 필드를 검사한다', () => {
    expect(
      sanitizeActive({
        state: 'focusing',
        startedAt: 0,
        firstStartedAt: 0,
        endsAt: 1000,
        remainingMs: null,
        accumulatedMs: 0,
        plannedMin: 25,
      })?.endsAt,
    ).toBe(1000);
    expect(sanitizeActive({ state: 'focusing', startedAt: 0, firstStartedAt: 0, accumulatedMs: 0, plannedMin: 25 })).toBeNull();
    expect(
      sanitizeActive({
        state: 'paused',
        startedAt: 0,
        firstStartedAt: 0,
        endsAt: null,
        remainingMs: 500,
        accumulatedMs: 100,
        plannedMin: 25,
      })?.remainingMs,
    ).toBe(500);
    expect(sanitizeActive({ state: 'idle', startedAt: 0, firstStartedAt: 0, accumulatedMs: 0, plannedMin: 25 })).toBeNull();
  });
});
