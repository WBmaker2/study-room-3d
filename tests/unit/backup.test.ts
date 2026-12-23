import { describe, expect, it } from 'vitest';
import {
  BACKUP_APP,
  BACKUP_VERSION,
  backupFileName,
  buildBackup,
  decodeBackupCode,
  encodeBackupCode,
  parseBackupText,
  sanitizeBackup,
  writeBackupToStorage,
} from '../../src/app/backup';
import {
  clearAllData,
  createKeyValueStore,
  loadActive,
  loadGarden,
  loadGoal,
  loadProfile,
  loadSessions,
  loadSettings,
  type StorageLike,
} from '../../src/app/storage';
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

const profile: Profile = {
  nickname: '초록고래',
  avatarColor: '#3b82f6',
  lampColor: '#fbbf24',
  accessory: 2,
  seatId: 'r0c0',
  viewMode: '3d',
};

const session: Session = {
  id: 's_1_25',
  date: '2026-12-23',
  startedAt: 1000,
  endedAt: 1000 + 25 * 60_000,
  plannedMin: 25,
  focusMin: 25,
  completed: true,
  mode: 'focus',
};

function sample() {
  return buildBackup(
    {
      profile,
      settings: { ...DEFAULT_SETTINGS, focusMin: 30, soundId: 'rain', weeklyGoalBlocks: 12 },
      sessions: [session],
      active: null,
      goal: { date: '2026-12-23', text: '수학 오답 노트' },
    },
    1_798_000_000_000,
  );
}

describe('backup: 생성과 검증', () => {
  it('현재 상태를 버전 붙은 백업으로 만든다', () => {
    const data = sample();
    expect(data.app).toBe(BACKUP_APP);
    expect(data.version).toBe(BACKUP_VERSION);
    expect(data.profile).toEqual(profile);
    expect(data.settings.focusMin).toBe(30);
    expect(data.sessions).toHaveLength(1);
    expect(data.goal?.text).toBe('수학 오답 노트');
  });

  it('앱 이름·버전이 다르거나 세션 배열이 없으면 거부한다', () => {
    expect(sanitizeBackup(null)).toBeNull();
    expect(sanitizeBackup({ ...sample(), app: 'other' })).toBeNull();
    expect(sanitizeBackup({ ...sample(), version: 2 })).toBeNull();
    expect(sanitizeBackup({ ...sample(), sessions: 'nope' })).toBeNull();
  });

  it('백업 안의 잘못된 값은 안전하게 고친다', () => {
    const data = sanitizeBackup({
      ...sample(),
      profile: { ...profile, seatId: 'r9c9', accessory: 9 },
      settings: { ...DEFAULT_SETTINGS, focusMin: 999, theme: 'neon' },
      goal: { date: '2026-12-23', text: '  목표\u0007  ' },
    });
    expect(data?.profile).toBeNull(); // 잘못된 좌석이면 프로필을 버리지 않고 null? — 현재 sanitizeProfile은 null 반환
    expect(data?.settings.focusMin).toBe(90);
    expect(data?.settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(data?.goal?.text).toBe('목표');
  });

  it('파일 이름은 날짜가 들어간다', () => {
    const ts = new Date(2026, 11, 23, 10, 0).getTime();
    expect(backupFileName(ts)).toBe('mogaksil-backup-20261223.json');
  });
});

describe('backup: 기록 코드', () => {
  it('기록 코드로 만들었다가 그대로 복원한다 (gzip 또는 평문)', async () => {
    const data = sample();
    const code = await encodeBackupCode(data);
    expect(code.startsWith('MGK1:') || code.startsWith('MGK1P:')).toBe(true);
    const decoded = await decodeBackupCode(code);
    expect(decoded).toEqual(data);
  });

  it('줄바꿈·공백이 섞여도 해독한다', async () => {
    const code = await encodeBackupCode(sample());
    const spaced = `${code.slice(0, 12)}\n${code.slice(12)}  `;
    expect(await decodeBackupCode(spaced)).not.toBeNull();
  });

  it('손상된 코드나 다른 문자열은 null이다', async () => {
    expect(await decodeBackupCode('MGK1:')).toBeNull();
    expect(await decodeBackupCode('MGK1:!!!!')).toBeNull();
    expect(await decodeBackupCode('hello')).toBeNull();
    expect(await parseBackupText('not a backup')).toBeNull();
  });

  it('평문 접두사(MGK1P:) 코드도 읽는다', async () => {
    const json = JSON.stringify(sample());
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    const b64u = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const decoded = await decodeBackupCode(`MGK1P:${b64u}`);
    expect(decoded?.sessions).toHaveLength(1);
  });

  it('파일 텍스트(JSON)와 기록 코드 모두 parseBackupText로 읽는다', async () => {
    const data = sample();
    expect((await parseBackupText(JSON.stringify(data)))?.profile?.nickname).toBe('초록고래');
    expect((await parseBackupText(await encodeBackupCode(data)))?.sessions).toHaveLength(1);
  });
});

describe('backup: 저장소에 쓰기', () => {
  it('기존 데이터를 덮어쓰고 화분은 세션에서 다시 계산한다', () => {
    const kv = createKeyValueStore([new FakeStorage()]);
    const data = sample();
    writeBackupToStorage(kv, data);
    expect(loadProfile(kv)).toEqual(profile);
    expect(loadSettings(kv).focusMin).toBe(30);
    expect(loadSessions(kv)).toEqual([session]);
    expect(loadGoal(kv)?.text).toBe('수학 오답 노트');
    expect(loadGarden(kv)).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
    expect(loadActive(kv)).toBeNull();
    clearAllData(kv);
    expect(loadProfile(kv)).toBeNull();
    expect(loadGoal(kv)).toBeNull();
  });
});
