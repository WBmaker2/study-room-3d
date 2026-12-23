import type { AppState } from '../app/store';
import { daySummary } from '../domain/sessions';
import { localDate, remainingMs } from '../domain/timer';
import type { PresenceDraft, RoomStatus } from './types';

export const AWAY_IDLE_MS = 60_000;

/** 상대가 보낸 남은 초를 받은 시각 기준으로 줄여서 계산한다. 자리 비움이면 0. */
export function effectiveRemainingSec(
  peer: { status: RoomStatus; remainingSec: number; receivedAt?: number },
  now: number,
): number {
  if (peer.status === 'away') return 0;
  if (peer.receivedAt === undefined) return Math.max(0, Math.floor(peer.remainingSec));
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
  let remainingSec = 0;
  if (!opts.hidden && opts.idleMs < AWAY_IDLE_MS) {
    if (active?.state === 'focusing' || active?.state === 'paused') {
      status = 'focusing';
      remainingSec = Math.min(5400, Math.ceil(remainingMs(active, now) / 1000));
    } else if (active?.state === 'break' || active?.state === 'breakPaused') {
      status = 'break';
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
    remainingSec,
    todayFocusMin: daySummary(state.sessions, localDate(now)).focusMin,
  };
}

/** 같은 내용이면 다시 보내지 않도록 비교하는 문자열 */
export function presenceSignature(draft: PresenceDraft | null): string {
  if (!draft) return '';
  return [
    draft.nickname,
    draft.avatarColor,
    draft.lampColor,
    draft.accessory,
    draft.seatId,
    draft.status,
    draft.remainingSec,
    draft.todayFocusMin,
  ].join('|');
}
