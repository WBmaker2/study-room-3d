import { describe, expect, it } from 'vitest';
import {
  calcWeeklyStreak,
  heatmapWeeks,
  monthlyStats,
  weekStartDate,
  weeklyStats,
  weeklyStreakLabel,
} from '../../src/domain/sessions';
import { localDate } from '../../src/domain/timer';
import type { Session } from '../../src/domain/types';

function makeSession(date: string, focusMin = 25, completed = true, idSuffix = ''): Session {
  const [y, m, d] = date.split('-').map(Number);
  const startedAt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 20, 0).getTime();
  return {
    id: `s_${date}_${completed ? 'c' : 'p'}_${idSuffix}`,
    date,
    startedAt,
    endedAt: startedAt + focusMin * 60_000,
    plannedMin: 25,
    focusMin,
    completed,
    mode: 'focus',
  };
}

const WED = new Date(2026, 11, 23, 21, 0).getTime(); // 2026-12-23 수요일
const THU = new Date(2026, 11, 24, 9, 0).getTime(); // 2026-12-24 목요일

describe('sessions v2: 주간 시작·주간 통계', () => {
  it('주간 시작은 로컬 월요일이다', () => {
    expect(weekStartDate(WED)).toBe('2026-12-21');
    expect(weekStartDate(new Date(2026, 11, 20, 12).getTime())).toBe('2026-12-14'); // 일요일
    expect(weekStartDate(new Date(2026, 11, 21, 0, 5).getTime())).toBe('2026-12-21'); // 월요일
  });

  it('이번 주(월~일) 완료 블록과 공부한 날, 목표 달성을 센다', () => {
    const sessions = [
      makeSession('2026-12-20', 25, true, 'lastweek'),
      makeSession('2026-12-21', 25, true, 'a'),
      makeSession('2026-12-21', 25, true, 'b'),
      makeSession('2026-12-22', 10, false, 'c'),
      makeSession('2026-12-23', 25, true, 'd'),
    ];
    const week = weeklyStats(sessions, THU, 3);
    expect(week).toEqual({
      weekStart: '2026-12-21',
      focusMin: 85,
      blocks: 3,
      activeDays: 3,
      goalBlocks: 3,
      achieved: true,
    });
  });

  it('목표가 1 미만이어도 최소 1블록으로 계산한다', () => {
    expect(weeklyStats([], WED, 0).goalBlocks).toBe(1);
  });

  it('주간 연속: 이번 주 달성 시 포함, 미달이면 지난주까지 센다', () => {
    const s = (date: string, i: string) => makeSession(date, 25, true, i);
    const sessions = [
      // 지난주(12/14~12/20) 2블록
      s('2026-12-15', 'p1'),
      s('2026-12-16', 'p2'),
      // 전주(12/7~12/13) 2블록
      s('2026-12-08', 'q1'),
      s('2026-12-09', 'q2'),
      // 이번 주(12/21~) 1블록
      s('2026-12-22', 'r1'),
    ];
    const before = calcWeeklyStreak(sessions, WED, 2);
    expect(before).toEqual({ weeks: 2, includesThisWeek: false });
    expect(weeklyStreakLabel(before)).toBe('지난주까지 2주 연속');

    sessions.push(s('2026-12-23', 'r2'));
    const after = calcWeeklyStreak(sessions, WED, 2);
    expect(after).toEqual({ weeks: 3, includesThisWeek: true });
    expect(weeklyStreakLabel(after)).toBe('3주 연속 목표 달성!');
  });

  it('이번 주에 처음 목표를 채우면 1주차로 표시한다', () => {
    const streak = calcWeeklyStreak([makeSession('2026-12-21', 25, true, 'a')], WED, 1);
    expect(streak).toEqual({ weeks: 1, includesThisWeek: true });
    expect(weeklyStreakLabel(streak)).toBe('이번 주 목표 달성!');
  });

  it('끊긴 주가 있으면 거기서 멈춘다', () => {
    const sessions = [
      makeSession('2026-12-01', 25, true, 'a'),
      makeSession('2026-12-02', 25, true, 'b'),
      makeSession('2026-12-09', 25, true, 'c'),
    ];
    expect(calcWeeklyStreak(sessions, WED, 2)).toEqual({ weeks: 0, includesThisWeek: false });
    expect(weeklyStreakLabel({ weeks: 0, includesThisWeek: false })).toBe('주간 목표에 도전해 보세요');
  });
});

describe('sessions v2: 4주 히트맵', () => {
  it('오늘 포함 4주(28칸)를 월요일 시작으로 채우고 미래 날짜를 표시한다', () => {
    const sessions = [makeSession('2026-12-23', 50, true, 'a'), makeSession('2026-12-21', 25, true, 'b')];
    const cells = heatmapWeeks(sessions, WED, 4);
    expect(cells).toHaveLength(28);
    expect(cells[0]?.date).toBe('2026-11-30'); // 이번 주 월요일(12/21)의 3주 전 월요일
    expect(cells[0]?.weekday).toBe(0);
    expect(cells[27]?.date).toBe('2026-12-27');
    expect(cells[27]?.isFuture).toBe(true);
    const today = cells.find((c) => c.date === '2026-12-23');
    expect(today).toMatchObject({ focusMin: 50, blocks: 1, isToday: true, isFuture: false, weekday: 2 });
    const future = cells.filter((c) => c.isFuture);
    expect(future).toHaveLength(4); // 목~일
    expect(future.every((c) => c.focusMin === 0)).toBe(true);
    expect(cells.find((c) => c.date === '2026-12-22')).toMatchObject({ focusMin: 0, blocks: 0 });
  });
});

describe('sessions v2: 월간 통계', () => {
  it('이번 달 세션만 합치고 활동 일수를 센다', () => {
    const sessions = [
      makeSession('2026-11-30', 25, true, 'prev'),
      makeSession('2026-12-01', 25, true, 'a'),
      makeSession('2026-12-01', 15, false, 'b'),
      makeSession('2026-12-23', 25, true, 'c'),
    ];
    const month = monthlyStats(sessions, WED);
    expect(month).toEqual({
      month: '2026-12',
      focusMin: 65,
      blocks: 2,
      activeDays: 2,
      sessions: 3,
    });
    expect(localDate(WED)).toBe('2026-12-23');
  });
});
