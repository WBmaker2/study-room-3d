import type { ActiveTimer, Session } from './types';

export const MINUTE_MS = 60_000;
export const RECOVERY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** 기기 로컬 날짜를 YYYY-MM-DD로 반환한다. UTC(toISOString)를 쓰지 않는다. */
export function localDate(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function startFocus(now: number, plannedMin: number): ActiveTimer {
  return {
    state: 'focusing',
    startedAt: now,
    firstStartedAt: now,
    endsAt: now + plannedMin * MINUTE_MS,
    remainingMs: null,
    accumulatedMs: 0,
    plannedMin,
  };
}

export function startBreak(now: number, breakMin: number, firstStartedAt = now): ActiveTimer {
  return {
    state: 'break',
    startedAt: now,
    firstStartedAt,
    endsAt: now + breakMin * MINUTE_MS,
    remainingMs: null,
    accumulatedMs: 0,
    plannedMin: breakMin,
  };
}

export function pause(t: ActiveTimer, now: number): ActiveTimer {
  if ((t.state !== 'focusing' && t.state !== 'break') || t.endsAt == null) return t;
  const nextState = t.state === 'focusing' ? 'paused' : 'breakPaused';
  const elapsed = Math.max(0, Math.min(now, t.endsAt) - t.startedAt);
  return {
    ...t,
    state: nextState,
    accumulatedMs: t.accumulatedMs + elapsed,
    remainingMs: Math.max(0, t.endsAt - now),
    endsAt: null,
  };
}

export function resume(t: ActiveTimer, now: number): ActiveTimer {
  if ((t.state !== 'paused' && t.state !== 'breakPaused') || t.remainingMs == null) return t;
  const nextState = t.state === 'paused' ? 'focusing' : 'break';
  return {
    ...t,
    state: nextState,
    startedAt: now,
    endsAt: now + t.remainingMs,
    remainingMs: null,
  };
}

export function remainingMs(t: ActiveTimer, now: number): number {
  if (t.endsAt != null) return Math.max(0, t.endsAt - now);
  return Math.max(0, t.remainingMs ?? 0);
}

/** focusing 중 지금까지 집중한 시간(ms). paused면 누적 시간만. */
export function focusElapsedMs(t: ActiveTimer, now: number): number {
  if (t.state === 'focusing' && t.endsAt != null) {
    return t.accumulatedMs + Math.max(0, Math.min(now, t.endsAt) - t.startedAt);
  }
  if (t.state === 'paused') return t.accumulatedMs;
  return 0;
}

/** 수동 종료가 기록 대상인지: 계획 시간의 50% 이상 집중했는가 */
export function isManualEndRecordable(t: ActiveTimer, now: number): boolean {
  return focusElapsedMs(t, now) >= t.plannedMin * MINUTE_MS * 0.5;
}

/** focusing이 예정 시각을 지났으면 완료 세션을 반환한다. 그 외에는 null. */
export function finishIfDue(t: ActiveTimer, now: number): Session | null {
  if (t.state !== 'focusing' || t.endsAt == null || now < t.endsAt) return null;
  const focusMs = t.accumulatedMs + Math.max(0, t.endsAt - t.startedAt);
  return {
    id: `s_${t.firstStartedAt}_${t.plannedMin}`,
    date: localDate(t.endsAt),
    startedAt: t.firstStartedAt,
    endedAt: t.endsAt,
    plannedMin: t.plannedMin,
    focusMin: Math.floor(focusMs / MINUTE_MS),
    completed: true,
    mode: 'focus',
  };
}

/** 수동 종료: 50% 이상이면 completed:false 세션, 미만이면 null. */
export function endManually(t: ActiveTimer, now: number): Session | null {
  if (t.state !== 'focusing' && t.state !== 'paused') return null;
  const elapsed = focusElapsedMs(t, now);
  if (elapsed < t.plannedMin * MINUTE_MS * 0.5) return null;
  return {
    id: `s_${t.firstStartedAt}_${t.plannedMin}`,
    date: localDate(now),
    startedAt: t.firstStartedAt,
    endedAt: now,
    plannedMin: t.plannedMin,
    focusMin: Math.floor(elapsed / MINUTE_MS),
    completed: false,
    mode: 'focus',
  };
}

export function breakFinishedIfDue(t: ActiveTimer, now: number): boolean {
  return t.state === 'break' && t.endsAt != null && now >= t.endsAt;
}

/** mm:ss (분은 90분까지 두 자리 이상) */
export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** "HH:MM" 로컬 시각 */
export function formatTimeOfDay(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
