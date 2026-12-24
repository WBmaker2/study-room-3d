import type { AppState } from '../app/store';
import { daySummary } from '../domain/sessions';
import { localDate, remainingMs } from '../domain/timer';
import type { PresenceDraft, RoomStatus } from './types';

export const AWAY_IDLE_MS = 60_000;

/** 상대가 보낸 남은 초를 받은 시각 기준으로 줄여서 계산한다. 자리 비움이면 0. */
export function effectiveRemainingSec(
  peer: { status: RoomStatus; remainingSec: number; receivedAt?: number; paused?: boolean },
  now: number,
): number {
  if (peer.status === 'away') return 0;
  // 일시정지 중이면 남은 시간이 줄지 않으므로 받은 값 그대로 둔다.
  if (peer.paused === true || peer.receivedAt === undefined) {
    return Math.max(0, Math.floor(peer.remainingSec));
  }
  const elapsed = Math.max(0, (now - peer.receivedAt) / 1000);
  return Math.max(0, Math.floor(peer.remainingSec - elapsed));
}

/** 지금 내 상태를 방에 알릴 presence 내용으로 만든다. 60초 무입력·탭 숨김은 자리 비움. */
export function buildMyPresence(
  state: AppState,
  now: number,
  opts: { hidden: boolean; idleMs: number },
): PresenceDraft | null {
  const profile = state.profile;
  if (!profile || !profile.seatId) return null;
  const active = state.active;
  let status: RoomStatus = 'away';
  let paused = false;
  let remainingSec = 0;
  if (!opts.hidden && opts.idleMs < AWAY_IDLE_MS) {
    if (active?.state === 'focusing' || active?.state === 'paused') {
      status = 'focusing';
      paused = active.state === 'paused';
      remainingSec = Math.min(5400, Math.ceil(remainingMs(active, now) / 1000));
    } else if (active?.state === 'break' || active?.state === 'breakPaused') {
      status = 'break';
      paused = active.state === 'breakPaused';
      remainingSec = Math.min(5400, Math.ceil(remainingMs(active, now) / 1000));
    }
  }
  return {
    nickname: profile.nickname,
    avatarColor: profile.avatarColor,
    lampColor: profile.lampColor,
    accessory: profile.accessory ?? 0,
    seatId: profile.seatId,
    status,
    paused,
    remainingSec,
    todayFocusMin: daySummary(state.sessions, localDate(now)).focusMin,
  };
}

/** 같은 내용이면 다시 보내지 않도록 비교하는 문자열 (남은 시간 초 단위 변화 포함) */
export function presenceSignature(draft: PresenceDraft | null): string {
  if (!draft) return '';
  return [
    draft.nickname,
    draft.avatarColor,
    draft.lampColor,
    draft.accessory,
    draft.seatId,
    draft.status,
    draft.paused ? '1' : '0',
    draft.remainingSec,
    draft.todayFocusMin,
  ].join('|');
}

/**
 * 서버에 다시 보낼 만큼 의미 있게 바뀌었는지 비교하는 문자열.
 * 남은 시간(remainingSec)은 상대가 받은 시각 이후 스스로 줄여 계산하므로 빼서,
 * 타이머가 도는 중의 클릭·입력마다 presence를 다시 쓰지 않게 한다.
 * 상태·좌석·꾸미기·오늘 집중 분이 바뀌거나 타이머 상태가 바뀔 때만 새로 보낸다.
 */
export function presenceChangeSignature(draft: PresenceDraft | null): string {
  if (!draft) return '';
  return [
    draft.nickname,
    draft.avatarColor,
    draft.lampColor,
    draft.accessory,
    draft.seatId,
    draft.status,
    draft.paused ? '1' : '0',
    draft.todayFocusMin,
  ].join('|');
}

/**
 * 방의 lastSeenAt(방 자동 정리 기준)을 갱신할 담당자 한 명을 고른다.
 * 화면이 보이고 타이머/휴식 중인 참여자 중 호스트를 우선하고, 없으면 uid가 가장 작은 사람.
 * 모두 자리 비움이면 호스트(없으면 uid 순 첫 사람)가 맡는다. 한 명만 서버에 쓰게 해
 * 참여자 수만큼 늘어나던 하트비트 쓰기·브로드캐스트를 줄인다.
 */
export function selectRoomKeeper(
  hostUid: string,
  statuses: Record<string, RoomStatus | string>,
): string | null {
  const uids = Object.keys(statuses).sort();
  if (uids.length === 0) return null;
  const active = uids.filter((uid) => statuses[uid] !== 'away');
  const pool = active.length > 0 ? active : uids;
  if (pool.includes(hostUid)) return hostUid;
  return pool[0] ?? null;
}
