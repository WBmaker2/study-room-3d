import type { ActiveTimer, Garden, Goal, Profile, Session, TimerSettings } from '../domain/types';
import { gardensEqual, recomputeGarden } from '../domain/garden';
import { appendSession } from '../domain/sessions';
import { RECOVERY_WINDOW_MS, finishIfDue, localDate } from '../domain/timer';
import {
  loadActive,
  loadGarden,
  loadGoal,
  loadProfile,
  loadSessions,
  loadSettings,
  saveActive,
  saveGarden,
  saveSessions,
  type KeyValueStore,
} from './storage';

export type Recovery =
  | { kind: 'completed'; session: Session }
  | { kind: 'discarded' }
  | null;

export type BootstrapResult = {
  profile: Profile | null;
  settings: TimerSettings;
  sessions: Session[];
  active: ActiveTimer | null;
  garden: Garden;
  goal: Goal | null;
  recovery: Recovery;
  storagePersistent: boolean;
};

/**
 * 저장 데이터를 읽어 복구한다.
 * - garden은 항상 세션에서 다시 계산해 어긋나면 덮어쓴다.
 * - 탭이 닫힌 사이 endsAt이 지난 focusing 타이머는 24시간 이내일 때만 완료 세션으로 복구한다.
 */
export function bootstrap(kv: KeyValueStore, now: number): BootstrapResult {
  const profile = loadProfile(kv);
  const settings = loadSettings(kv);
  let sessions = loadSessions(kv);
  let active = loadActive(kv);
  const goal = loadGoal(kv);
  let recovery: Recovery = null;

  if (active) {
    const stale = now - active.firstStartedAt > RECOVERY_WINDOW_MS;
    if (active.state === 'focusing') {
      if (active.endsAt != null && now >= active.endsAt) {
        const overdue = now - active.endsAt;
        if (overdue <= RECOVERY_WINDOW_MS) {
          const session = finishIfDue(active, now);
          if (session) {
            sessions = appendSession(sessions, session);
            recovery = { kind: 'completed', session };
          }
        } else {
          recovery = { kind: 'discarded' };
        }
        active = null;
      } else if (stale) {
        active = null;
        recovery = { kind: 'discarded' };
      }
    } else if (active.state === 'break') {
      if (active.endsAt != null && now >= active.endsAt) {
        active = null;
      } else if (stale) {
        active = null;
      }
    } else if (stale) {
      // paused / breakPaused 상태로 하루 넘게 방치된 타이머는 버린다.
      active = null;
      recovery = { kind: 'discarded' };
    }
  }

  const reco = recomputeGarden(sessions);
  const storedGarden = loadGarden(kv);
  const garden = gardensEqual(reco, storedGarden) ? storedGarden : reco;
  if (!gardensEqual(reco, storedGarden)) saveGarden(kv, garden);

  // 정리된 값은 즉시 저장해 다음 부팅에서 같은 복구가 반복되지 않게 한다.
  saveActive(kv, active);
  if (recovery?.kind === 'completed') saveSessions(kv, sessions);

  return {
    profile,
    settings,
    sessions,
    active,
    garden,
    goal,
    recovery,
    storagePersistent: kv.persistent,
  };
}

/** 세션을 추가하고 garden을 갱신해 저장한다. 중복 id면 세션을 추가하지 않는다. */
export function commitSession(
  kv: KeyValueStore,
  sessions: readonly Session[],
  session: Session,
): { sessions: Session[]; garden: Garden; added: boolean } {
  const added = !sessions.some((s) => s.id === session.id);
  const next = added ? appendSession(sessions, session) : [...sessions];
  const garden = recomputeGarden(next);
  if (added) {
    saveSessions(kv, next);
    saveGarden(kv, garden);
  }
  return { sessions: next, garden, added };
}

/** 세션이 날짜 경계를 넘어 기록될 때를 대비한 헬퍼 (테스트·복구용) */
export function sessionDate(endedAt: number): string {
  return localDate(endedAt);
}
