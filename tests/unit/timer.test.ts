import { describe, expect, it } from 'vitest';
import {
  breakFinishedIfDue,
  endManually,
  finishIfDue,
  focusElapsedMs,
  formatClock,
  formatTimeOfDay,
  isManualEndRecordable,
  localDate,
  pause,
  remainingMs,
  resume,
  startBreak,
  startFocus,
} from '../../src/domain/timer';

const MIN = 60_000;
const T0 = new Date(2026, 11, 23, 19, 30, 0).getTime();

describe('timer: 시작과 완료', () => {
  it('startFocus는 now + plannedMin분을 endsAt으로 잡는다', () => {
    const t = startFocus(T0, 25);
    expect(t.state).toBe('focusing');
    expect(t.endsAt).toBe(T0 + 25 * MIN);
    expect(t.firstStartedAt).toBe(T0);
    expect(t.accumulatedMs).toBe(0);
  });

  it('완료 전에는 finishIfDue가 null이다', () => {
    const t = startFocus(T0, 25);
    expect(finishIfDue(t, T0 + 25 * MIN - 1)).toBeNull();
  });

  it('endsAt에 도달하면 완료 세션을 반환한다', () => {
    const t = startFocus(T0, 25);
    const s = finishIfDue(t, T0 + 25 * MIN);
    expect(s).not.toBeNull();
    expect(s?.completed).toBe(true);
    expect(s?.focusMin).toBe(25);
    expect(s?.plannedMin).toBe(25);
    expect(s?.endedAt).toBe(T0 + 25 * MIN);
    expect(s?.startedAt).toBe(T0);
    expect(s?.date).toBe('2026-12-23');
    expect(s?.id).toBe(`s_${T0}_25`);
  });

  it('백그라운드 지연 후 완료해도 endedAt은 endsAt과 같다', () => {
    const t = startFocus(T0, 25);
    const lateNow = T0 + 25 * MIN + 7 * MIN;
    const s = finishIfDue(t, lateNow);
    expect(s?.endedAt).toBe(T0 + 25 * MIN);
    expect(s?.focusMin).toBe(25);
  });

  it('remainingMs는 endsAt 기준으로 줄어든다', () => {
    const t = startFocus(T0, 25);
    expect(remainingMs(t, T0 + 10 * MIN)).toBe(15 * MIN);
    expect(remainingMs(t, T0 + 30 * MIN)).toBe(0);
  });
});

describe('timer: 일시정지와 재개', () => {
  it('일시정지하면 남은 시간을 저장하고 endsAt을 비운다', () => {
    const t = startFocus(T0, 25);
    const paused = pause(t, T0 + 10 * MIN);
    expect(paused.state).toBe('paused');
    expect(paused.endsAt).toBeNull();
    expect(paused.remainingMs).toBe(15 * MIN);
    expect(paused.accumulatedMs).toBe(10 * MIN);
  });

  it('재개하면 남은 시간만큼 새 endsAt을 잡고 누적 시간은 유지한다', () => {
    const t = startFocus(T0, 25);
    const paused = pause(t, T0 + 10 * MIN);
    const resumed = resume(paused, T0 + 60 * MIN);
    expect(resumed.state).toBe('focusing');
    expect(resumed.endsAt).toBe(T0 + 75 * MIN);
    expect(resumed.accumulatedMs).toBe(10 * MIN);
    expect(resumed.firstStartedAt).toBe(T0);
    const s = finishIfDue(resumed, T0 + 80 * MIN);
    expect(s?.focusMin).toBe(25);
    expect(s?.endedAt).toBe(T0 + 75 * MIN);
  });

  it('여러 번 일시정지해도 누적 시간이 보존된다', () => {
    let t = startFocus(T0, 25);
    t = pause(t, T0 + 5 * MIN); // 20분 남음, 누적 5
    t = resume(t, T0 + 15 * MIN);
    t = pause(t, T0 + 25 * MIN); // 10분 경과, 누적 15, 10분 남음
    expect(t.accumulatedMs).toBe(15 * MIN);
    expect(t.remainingMs).toBe(10 * MIN);
    t = resume(t, T0 + 40 * MIN);
    expect(finishIfDue(t, T0 + 49 * MIN)).toBeNull();
    const s = finishIfDue(t, T0 + 50 * MIN);
    expect(s?.focusMin).toBe(25);
  });

  it('일시정지 시각이 endsAt을 넘으면 경과를 endsAt에서 자른다', () => {
    const t = startFocus(T0, 25);
    const paused = pause(t, T0 + 40 * MIN);
    expect(paused.accumulatedMs).toBe(25 * MIN);
    expect(paused.remainingMs).toBe(0);
  });

  it('이미 실행 중이 아니면 pause/resume은 같은 객체를 돌려준다', () => {
    const t = startFocus(T0, 25);
    expect(pause(pause(t, T0 + MIN), T0 + 2 * MIN).state).toBe('paused');
    const paused = pause(t, T0 + MIN);
    expect(resume(resume(paused, T0 + 2 * MIN), T0 + 3 * MIN).state).toBe('focusing');
  });
});

describe('timer: 수동 종료 50% 기준', () => {
  it('계획의 50% 이상이면 completed:false 세션을 만든다', () => {
    const t = startFocus(T0, 25);
    const now = T0 + 12.5 * MIN;
    expect(isManualEndRecordable(t, now)).toBe(true);
    const s = endManually(t, now);
    expect(s).not.toBeNull();
    expect(s?.completed).toBe(false);
    expect(s?.focusMin).toBe(12);
    expect(s?.plannedMin).toBe(25);
    expect(s?.endedAt).toBe(now);
  });

  it('계획의 50% 미만이면 기록하지 않는다', () => {
    const t = startFocus(T0, 25);
    const now = T0 + 12.5 * MIN - 1;
    expect(isManualEndRecordable(t, now)).toBe(false);
    expect(endManually(t, now)).toBeNull();
  });

  it('일시정지 상태의 수동 종료는 누적 시간만 센다', () => {
    const t = pause(startFocus(T0, 25), T0 + 15 * MIN);
    expect(focusElapsedMs(t, T0 + 60 * MIN)).toBe(15 * MIN);
    const s = endManually(t, T0 + 60 * MIN);
    expect(s?.focusMin).toBe(15);
    expect(s?.completed).toBe(false);
  });

  it('endManually는 20분 시점에 20분을 기록한다', () => {
    const s = endManually(startFocus(T0, 25), T0 + 20 * MIN);
    expect(s?.focusMin).toBe(20);
  });
});

describe('timer: 휴식', () => {
  it('휴식은 endsAt이 지나도 세션을 만들지 않는다', () => {
    const b = startBreak(T0, 5);
    expect(b.state).toBe('break');
    expect(finishIfDue(b, T0 + 10 * MIN)).toBeNull();
    expect(breakFinishedIfDue(b, T0 + 5 * MIN - 1)).toBe(false);
    expect(breakFinishedIfDue(b, T0 + 5 * MIN)).toBe(true);
  });

  it('휴식 일시정지·재개가 된다', () => {
    const b = startBreak(T0, 5);
    const p = pause(b, T0 + 2 * MIN);
    expect(p.state).toBe('breakPaused');
    expect(p.remainingMs).toBe(3 * MIN);
    const r = resume(p, T0 + 10 * MIN);
    expect(r.state).toBe('break');
    expect(r.endsAt).toBe(T0 + 13 * MIN);
    expect(breakFinishedIfDue(r, T0 + 13 * MIN)).toBe(true);
  });

  it('휴식 상태에서는 endManually가 null이다', () => {
    expect(endManually(startBreak(T0, 5), T0 + 4 * MIN)).toBeNull();
  });
});

describe('timer: 표시 형식', () => {
  it('formatClock은 mm:ss이고 90분은 90:00으로 표시한다', () => {
    expect(formatClock(25 * MIN)).toBe('25:00');
    expect(formatClock(90 * MIN)).toBe('90:00');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(-5000)).toBe('00:00');
    expect(formatClock(59_100)).toBe('01:00');
    expect(formatClock(24 * MIN + 37_000)).toBe('24:37');
  });

  it('localDate와 formatTimeOfDay는 로컬 시간 기준이다', () => {
    const ts = new Date(2026, 0, 2, 3, 4).getTime();
    expect(localDate(ts)).toBe('2026-01-02');
    expect(formatTimeOfDay(ts)).toBe('03:04');
  });
});
