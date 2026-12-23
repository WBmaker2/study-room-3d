import { describe, expect, it } from 'vitest';
import { bootstrap, commitSession } from '../../src/app/bootstrap';
import {
  createKeyValueStore,
  loadActive,
  loadGarden,
  loadSessions,
  saveActive,
  saveGarden,
  saveSessions,
  STORAGE_KEYS,
  type StorageLike,
} from '../../src/app/storage';
import { finishIfDue, startBreak, startFocus } from '../../src/domain/timer';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) ?? null) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const MIN = 60_000;
const T0 = new Date(2026, 11, 23, 19, 0).getTime();

function newStore() {
  return createKeyValueStore([new FakeStorage()]);
}

describe('bootstrap: 타이머 복구', () => {
  it('endsAt이 지난 focusing은 24시간 이내일 때 완료 세션 1개로 복구한다', () => {
    const kv = newStore();
    const timer = startFocus(T0, 25);
    saveActive(kv, timer);
    const now = T0 + 25 * MIN + 30 * MIN;

    const result = bootstrap(kv, now);
    expect(result.recovery?.kind).toBe('completed');
    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]?.endedAt).toBe(timer.endsAt);
    expect(result.sessions[0]?.completed).toBe(true);
    expect(result.active).toBeNull();
    expect(result.garden).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
    expect(loadActive(kv)).toBeNull();
  });

  it('다시 부팅해도 같은 세션이 중복 기록되지 않는다', () => {
    const kv = newStore();
    saveActive(kv, startFocus(T0, 25));
    const now = T0 + 25 * MIN + MIN;
    bootstrap(kv, now);
    const second = bootstrap(kv, now + 1000);
    expect(second.recovery).toBeNull();
    expect(second.sessions).toHaveLength(1);
  });

  it('endsAt이 24시간 넘게 지났으면 기록 없이 폐기한다', () => {
    const kv = newStore();
    saveActive(kv, startFocus(T0, 25));
    const now = T0 + 25 * MIN + 24 * 60 * MIN + 1;
    const result = bootstrap(kv, now);
    expect(result.recovery?.kind).toBe('discarded');
    expect(result.sessions).toHaveLength(0);
    expect(result.active).toBeNull();
    expect(loadActive(kv)).toBeNull();
  });

  it('아직 끝나지 않은 focusing은 그대로 복원한다', () => {
    const kv = newStore();
    const timer = startFocus(T0, 25);
    saveActive(kv, timer);
    const result = bootstrap(kv, T0 + 10 * MIN);
    expect(result.active).toEqual(timer);
    expect(result.recovery).toBeNull();
  });

  it('24시간 이내 paused는 그대로, 넘으면 폐기한다', () => {
    const kv = newStore();
    const paused = {
      ...startFocus(T0, 25),
      state: 'paused' as const,
      endsAt: null,
      remainingMs: 10 * MIN,
      accumulatedMs: 15 * MIN,
    };
    saveActive(kv, paused);
    const kept = bootstrap(kv, T0 + 2 * 60 * MIN);
    expect(kept.active?.state).toBe('paused');

    const kv2 = newStore();
    saveActive(kv2, paused);
    const dropped = bootstrap(kv2, T0 + 25 * 60 * MIN);
    expect(dropped.active).toBeNull();
    expect(dropped.recovery?.kind).toBe('discarded');
  });

  it('끝난 휴식은 조용히 지운다', () => {
    const kv = newStore();
    saveActive(kv, startBreak(T0, 5));
    const result = bootstrap(kv, T0 + 6 * MIN);
    expect(result.active).toBeNull();
    expect(result.recovery).toBeNull();
  });
});

describe('bootstrap: garden 재계산', () => {
  it('저장된 garden이 세션과 다르면 세션 기준으로 고친다', () => {
    const kv = newStore();
    const session = finishIfDue(startFocus(T0, 25), T0 + 25 * MIN);
    if (!session) throw new Error('session expected');
    saveSessions(kv, [session]);
    saveGarden(kv, { totalFocusMin: 999, blocksCompleted: 99 });

    const result = bootstrap(kv, T0 + 30 * MIN);
    expect(result.garden).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
    expect(loadGarden(kv)).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
  });

  it('garden 키가 없어도 세션에서 계산해 저장한다', () => {
    const kv = newStore();
    const session = finishIfDue(startFocus(T0, 25), T0 + 25 * MIN);
    if (!session) throw new Error('session expected');
    saveSessions(kv, [session]);
    const result = bootstrap(kv, T0 + 30 * MIN);
    expect(result.garden).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });
    expect(kv.get(STORAGE_KEYS.garden)).not.toBeNull();
  });
});

describe('bootstrap: commitSession 중복 방지', () => {
  it('같은 세션을 두 번 커밋해도 한 번만 기록된다', () => {
    const kv = newStore();
    const session = finishIfDue(startFocus(T0, 25), T0 + 25 * MIN);
    if (!session) throw new Error('session expected');
    const first = commitSession(kv, [], session);
    const second = commitSession(kv, first.sessions, session);
    expect(first.added).toBe(true);
    expect(second.added).toBe(false);
    expect(second.sessions).toHaveLength(1);
    expect(loadSessions(kv)).toHaveLength(1);
    expect(loadGarden(kv).blocksCompleted).toBe(1);
  });
});
