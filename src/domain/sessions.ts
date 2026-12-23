import type { Session } from './types';
import { localDate } from './timer';

export const MAX_SESSIONS = 500;

export type DaySummary = {
  date: string;
  focusMin: number;
  blocks: number;
};

export type DayBar = DaySummary & {
  weekday: number; // 0(일)~6(토)
  isToday: boolean;
};

export type Streak = {
  days: number;
  includesToday: boolean;
};

export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** endedAt 오름차순 정렬, id 중복 무시, 500개 초과 시 오래된 것부터 제거 */
export function appendSession(list: readonly Session[], session: Session): Session[] {
  if (list.some((s) => s.id === session.id)) return [...list];
  const next = [...list, session].sort(
    (a, b) => a.endedAt - b.endedAt || a.startedAt - b.startedAt,
  );
  return next.length > MAX_SESSIONS ? next.slice(next.length - MAX_SESSIONS) : next;
}

function parseDateParts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y ?? 1970, (m ?? 1) - 1, d ?? 1];
}

/** 로컬 날짜 문자열을 dayOffset만큼 이동 (정오 기준이라 DST에도 안전) */
export function shiftLocalDate(date: string, dayOffset: number): string {
  const [y, m, d] = parseDateParts(date);
  return localDate(new Date(y, m, d + dayOffset, 12).getTime());
}

export function daySummary(sessions: readonly Session[], date: string): DaySummary {
  let focusMin = 0;
  let blocks = 0;
  for (const s of sessions) {
    if (s.date !== date) continue;
    focusMin += s.focusMin;
    if (s.completed) blocks += 1;
  }
  return { date, focusMin, blocks };
}

/** 오늘 포함 최근 7일 (오래된 날 → 오늘) */
export function lastSevenDays(sessions: readonly Session[], now: number): DayBar[] {
  const today = localDate(now);
  const bars: DayBar[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const date = shiftLocalDate(today, -i);
    const [y, m, d] = parseDateParts(date);
    const weekday = new Date(y, m, d, 12).getDay();
    bars.push({ ...daySummary(sessions, date), weekday, isToday: i === 0 });
  }
  return bars;
}

/**
 * 완료 블록이 1개 이상 있는 날을 연속으로 센다.
 * 오늘 기록이 없어도 어제까지 이어졌으면 그 연속 일수를 반환한다(includesToday: false).
 */
export function calcStreak(sessions: readonly Session[], now: number): Streak {
  const doneDays = new Set<string>();
  for (const s of sessions) {
    if (s.completed && s.mode === 'focus') doneDays.add(s.date);
  }
  const today = localDate(now);
  let cursor: string;
  let includesToday = false;
  if (doneDays.has(today)) {
    cursor = today;
    includesToday = true;
  } else {
    cursor = shiftLocalDate(today, -1);
    if (!doneDays.has(cursor)) return { days: 0, includesToday: false };
  }
  let days = 0;
  while (doneDays.has(cursor)) {
    days += 1;
    cursor = shiftLocalDate(cursor, -1);
  }
  return { days, includesToday };
}

export function streakLabel(streak: Streak): string {
  if (streak.days <= 0) return '0일 연속';
  return streak.includesToday ? `${streak.days}일 연속` : `어제까지 ${streak.days}일`;
}

/** 최신 세션부터 limit개 */
export function recentSessions(sessions: readonly Session[], limit = 8): Session[] {
  return [...sessions].sort((a, b) => b.endedAt - a.endedAt).slice(0, limit);
}

/** 날짜별 완료 블록 수 (연속 일수 계산용 테스트 헬퍼) */
export function completedDates(sessions: readonly Session[]): string[] {
  return [...new Set(sessions.filter((s) => s.completed).map((s) => s.date))].sort();
}
