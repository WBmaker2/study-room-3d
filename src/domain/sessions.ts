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

export type WeeklyStats = {
  weekStart: string;
  focusMin: number;
  blocks: number;
  activeDays: number;
  goalBlocks: number;
  achieved: boolean;
};

export type WeeklyStreak = {
  weeks: number;
  includesThisWeek: boolean;
};

export type HeatCell = {
  date: string;
  weekday: number; // 0=월 … 6=일
  focusMin: number;
  blocks: number;
  isToday: boolean;
  isFuture: boolean;
};

export type MonthlyStats = {
  month: string; // YYYY-MM
  focusMin: number;
  blocks: number;
  activeDays: number;
  sessions: number;
};

/** 이번 주 월요일(로컬 날짜 YYYY-MM-DD) */
export function weekStartDate(now: number): string {
  const d = new Date(now);
  const dow = (d.getDay() + 6) % 7; // 월=0 … 일=6
  return localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow, 12).getTime());
}

/** 월요일 시작 주간 통계. blocks는 완료 블록, activeDays는 기록이 있는 날 수 */
export function weeklyStats(
  sessions: readonly Session[],
  now: number,
  goalBlocks: number,
): WeeklyStats {
  const start = weekStartDate(now);
  const end = shiftLocalDate(start, 6);
  let focusMin = 0;
  let blocks = 0;
  const days = new Set<string>();
  for (const s of sessions) {
    if (s.date < start || s.date > end) continue;
    focusMin += s.focusMin;
    if (s.completed) blocks += 1;
    days.add(s.date);
  }
  const goal = Math.max(1, Math.round(goalBlocks));
  return {
    weekStart: start,
    focusMin,
    blocks,
    activeDays: days.size,
    goalBlocks: goal,
    achieved: blocks >= goal,
  };
}

/** 주간 목표를 채운 주가 연속으로 이어진 수. 이번 주에 아직 미달이면 지난주까지 센다. */
export function calcWeeklyStreak(
  sessions: readonly Session[],
  now: number,
  goalBlocks: number,
): WeeklyStreak {
  const goal = Math.max(1, Math.round(goalBlocks));
  const blocksByWeek = new Map<string, number>();
  for (const s of sessions) {
    if (!s.completed) continue;
    const [y, m, d] = s.date.split('-').map(Number);
    if (!y || !m || !d) continue;
    const week = weekStartDate(new Date(y, m - 1, d, 12).getTime());
    blocksByWeek.set(week, (blocksByWeek.get(week) ?? 0) + 1);
  }
  const thisWeek = weekStartDate(now);
  let cursor: string;
  let includesThisWeek = false;
  if ((blocksByWeek.get(thisWeek) ?? 0) >= goal) {
    cursor = thisWeek;
    includesThisWeek = true;
  } else {
    cursor = shiftLocalDate(thisWeek, -7);
  }
  let weeks = 0;
  while ((blocksByWeek.get(cursor) ?? 0) >= goal) {
    weeks += 1;
    cursor = shiftLocalDate(cursor, -7);
  }
  return { weeks, includesThisWeek };
}

export function weeklyStreakLabel(streak: WeeklyStreak): string {
  if (streak.weeks <= 0) return '주간 목표에 도전해 보세요';
  if (streak.includesThisWeek) {
    return streak.weeks === 1 ? '이번 주 목표 달성!' : `${streak.weeks}주 연속 목표 달성!`;
  }
  return `지난주까지 ${streak.weeks}주 연속`;
}

/** 오늘 포함 4주(28일)를 월요일 시작 격자로 반환. 미래 날짜는 isFuture */
export function heatmapWeeks(sessions: readonly Session[], now: number, weeks = 4): HeatCell[] {
  const today = localDate(now);
  const thisMonday = weekStartDate(now);
  const start = shiftLocalDate(thisMonday, -(weeks - 1) * 7);
  const byDate = new Map<string, { focusMin: number; blocks: number }>();
  for (const s of sessions) {
    const cur = byDate.get(s.date) ?? { focusMin: 0, blocks: 0 };
    cur.focusMin += s.focusMin;
    if (s.completed) cur.blocks += 1;
    byDate.set(s.date, cur);
  }
  const cells: HeatCell[] = [];
  for (let i = 0; i < weeks * 7; i += 1) {
    const date = shiftLocalDate(start, i);
    const [y, m, d] = date.split('-').map(Number);
    const weekday = (new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12).getDay() + 6) % 7;
    const stat = byDate.get(date);
    cells.push({
      date,
      weekday,
      focusMin: stat?.focusMin ?? 0,
      blocks: stat?.blocks ?? 0,
      isToday: date === today,
      isFuture: date > today,
    });
  }
  return cells;
}

/** 이번 달(로컬) 요약 */
export function monthlyStats(sessions: readonly Session[], now: number): MonthlyStats {
  const d = new Date(now);
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  let focusMin = 0;
  let blocks = 0;
  let count = 0;
  const days = new Set<string>();
  for (const s of sessions) {
    if (!s.date.startsWith(`${month}-`)) continue;
    focusMin += s.focusMin;
    if (s.completed) blocks += 1;
    count += 1;
    days.add(s.date);
  }
  return { month, focusMin, blocks, activeDays: days.size, sessions: count };
}

/** 날짜별 완료 블록 수 (연속 일수 계산용 테스트 헬퍼) */
export function completedDates(sessions: readonly Session[]): string[] {
  return [...new Set(sessions.filter((s) => s.completed).map((s) => s.date))].sort();
}
