import { describe, expect, it } from 'vitest';
import {
  appendSession,
  calcStreak,
  daySummary,
  lastSevenDays,
  recentSessions,
  shiftLocalDate,
  streakLabel,
} from '../../src/domain/sessions';
import { localDate } from '../../src/domain/timer';
import type { Session } from '../../src/domain/types';

function makeSession(date: string, focusMin: number, completed = true, idSuffix = ''): Session {
  const [y, m, d] = date.split('-').map(Number);
  const startedAt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 20, 0).getTime();
  return {
    id: `s_${date}_${focusMin}_${completed ? 'c' : 'p'}${idSuffix}`,
    date,
    startedAt,
    endedAt: startedAt + focusMin * 60_000,
    plannedMin: 25,
    focusMin,
    completed,
    mode: 'focus',
  };
}

const NOW = new Date(2026, 11, 23, 21, 0).getTime(); // 2026-12-23 (수)

describe('sessions: appendSession', () => {
  it('endedAt 오름차순으로 정렬한다', () => {
    const a = appendSession([], makeSession('2026-12-23', 25, true, 'a'));
    const b = makeSession('2026-12-22', 25, true, 'b');
    const sorted = appendSession(a, b);
    expect(sorted.map((s) => s.date)).toEqual(['2026-12-22', '2026-12-23']);
  });

  it('같은 id는 중복 추가하지 않는다', () => {
    const s = makeSession('2026-12-23', 25);
    const once = appendSession([], s);
    const twice = appendSession(once, s);
    expect(twice).toHaveLength(1);
    expect(twice).not.toBe(once);
  });

  it('500개를 넘으면 오래된 것부터 정리한다', () => {
    let list: Session[] = [];
    const base = new Date(2026, 0, 1, 9, 0).getTime();
    for (let i = 0; i < 505; i += 1) {
      list = appendSession(list, {
        id: `s_${i}`,
        date: localDate(base + i * 3_600_000),
        startedAt: base + i * 3_600_000,
        endedAt: base + i * 3_600_000 + 60_000,
        plannedMin: 1,
        focusMin: 1,
        completed: true,
        mode: 'focus',
      });
    }
    expect(list).toHaveLength(500);
    expect(list[0]?.id).toBe('s_5');
    expect(list[499]?.id).toBe('s_504');
  });
});

describe('sessions: 날짜별 합계', () => {
  const sessions = [
    makeSession('2026-12-23', 25, true, '1'),
    makeSession('2026-12-23', 25, true, '2'),
    makeSession('2026-12-23', 15, false, '3'),
    makeSession('2026-12-22', 25, true, '4'),
  ];

  it('완료+미완료 세션의 focusMin을 합하고 블록은 완료만 센다', () => {
    expect(daySummary(sessions, '2026-12-23')).toEqual({ date: '2026-12-23', focusMin: 65, blocks: 2 });
  });

  it('기록이 없는 날은 0이다', () => {
    expect(daySummary(sessions, '2026-12-20')).toEqual({ date: '2026-12-20', focusMin: 0, blocks: 0 });
  });

  it('shiftLocalDate는 로컬 날짜를 이동한다', () => {
    expect(shiftLocalDate('2026-12-23', -1)).toBe('2026-12-22');
    expect(shiftLocalDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftLocalDate('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('sessions: 최근 7일', () => {
  it('오늘 포함 7일을 빈 날 0으로 채워 반환한다', () => {
    const sessions = [makeSession('2026-12-23', 50), makeSession('2026-12-21', 25)];
    const bars = lastSevenDays(sessions, NOW);
    expect(bars.map((b) => b.date)).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ]);
    expect(bars.map((b) => b.focusMin)).toEqual([0, 0, 0, 0, 25, 0, 50]);
    expect(bars[6]?.isToday).toBe(true);
    expect(bars[6]?.weekday).toBe(3); // 수요일
    expect(bars[0]?.weekday).toBe(4); // 목요일
  });
});

describe('sessions: 연속 일수(streak)', () => {
  it('오늘 완료 블록이 있으면 오늘을 포함한다', () => {
    const streak = calcStreak(
      [makeSession('2026-12-21', 25), makeSession('2026-12-22', 25), makeSession('2026-12-23', 25)],
      NOW,
    );
    expect(streak).toEqual({ days: 3, includesToday: true });
    expect(streakLabel(streak)).toBe('3일 연속');
  });

  it('오늘 기록이 없어도 어제까지 이어졌으면 어제까지 N일이다', () => {
    const streak = calcStreak(
      [makeSession('2026-12-20', 25), makeSession('2026-12-21', 25), makeSession('2026-12-22', 25)],
      NOW,
    );
    expect(streak).toEqual({ days: 3, includesToday: false });
    expect(streakLabel(streak)).toBe('어제까지 3일');
  });

  it('중간에 빈 날이 있으면 거기서 끊긴다', () => {
    const streak = calcStreak(
      [makeSession('2026-12-19', 25), makeSession('2026-12-21', 25), makeSession('2026-12-22', 25)],
      NOW,
    );
    expect(streak).toEqual({ days: 2, includesToday: false });
  });

  it('어제도 오늘도 없으면 0일이다', () => {
    const streak = calcStreak([makeSession('2026-12-20', 25)], NOW);
    expect(streak).toEqual({ days: 0, includesToday: false });
    expect(streakLabel(streak)).toBe('0일 연속');
  });

  it('완료되지 않은 세션은 streak에 포함하지 않는다', () => {
    const streak = calcStreak(
      [makeSession('2026-12-22', 25, true), makeSession('2026-12-23', 15, false)],
      NOW,
    );
    expect(streak).toEqual({ days: 1, includesToday: false });
  });

  it('한 날에 여러 블록이 있어도 하루로 센다', () => {
    const streak = calcStreak(
      [makeSession('2026-12-22', 25, true, 'a'), makeSession('2026-12-22', 25, true, 'b')],
      NOW,
    );
    expect(streak.days).toBe(1);
  });
});

describe('sessions: 최근 세션', () => {
  it('최신 종료 순으로 limit개를 반환한다', () => {
    const list = [
      makeSession('2026-12-21', 25, true, 'a'),
      makeSession('2026-12-23', 25, true, 'b'),
      makeSession('2026-12-22', 25, true, 'c'),
    ];
    const recent = recentSessions(list, 2);
    expect(recent.map((s) => s.date)).toEqual(['2026-12-23', '2026-12-22']);
  });
});
