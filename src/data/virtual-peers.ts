import { pickVirtualSeatIds } from '../domain/seats';
import { localDate } from '../domain/timer';
import type { Peer } from '../domain/types';

export const VIRTUAL_PEER_COUNT = 6;

/** 50분 주기: 25분 집중 → 5분 휴식 → 20분 집중 */
export const CYCLE_MIN = 50;
export const FOCUS_A_MIN = 25;
export const BREAK_MINUTES = 5;
export const FOCUS_B_MIN = 20;

/** 친구별 고정 오프셋(분) — 모두 같은 박자로 움직이지 않게 흩뿌린다 */
export const PEER_OFFSETS = [0, 8, 17, 25, 33, 42] as const;

export type VirtualPeerState = {
  status: 'focusing' | 'break';
  remainingSec: number;
};

/** 벽시계 절대 시각 기준으로 연습 친구 1명의 상태와 남은 초를 계산한다. */
export function peerStateAt(offsetMin: number, now: number): VirtualPeerState {
  const minuteOfDay = Math.floor(now / 60_000);
  const secInMinute = Math.floor((now % 60_000) / 1000);
  const pos = (((minuteOfDay + offsetMin) % CYCLE_MIN) + CYCLE_MIN) % CYCLE_MIN;
  if (pos < FOCUS_A_MIN) {
    return { status: 'focusing', remainingSec: (FOCUS_A_MIN - pos) * 60 - secInMinute };
  }
  if (pos < FOCUS_A_MIN + BREAK_MINUTES) {
    return {
      status: 'break',
      remainingSec: (FOCUS_A_MIN + BREAK_MINUTES - pos) * 60 - secInMinute,
    };
  }
  return { status: 'focusing', remainingSec: (CYCLE_MIN - pos) * 60 - secInMinute };
}

export function virtualPeerName(index: number): string {
  return `연습 친구 ${index + 1}`;
}

/**
 * 연습 친구 6명을 만든다. 내 좌석과 이미 앉은 실제 참여자 좌석은 피한다.
 * 실제 참여자가 없으면(occupied 비어 있음) 빈 자리 6곳에 그대로 배치된다.
 */
export function buildVirtualPeers(
  now: number,
  mySeatId: string | null,
  occupiedSeats: Iterable<string> = [],
  count: number = VIRTUAL_PEER_COUNT,
): Peer[] {
  const total = Math.max(0, Math.min(VIRTUAL_PEER_COUNT, Math.floor(count)));
  const seats = pickVirtualSeatIds(localDate(now), mySeatId, occupiedSeats, total);
  return seats.map((seatId, index) => {
    const state = peerStateAt(PEER_OFFSETS[index] ?? 0, now);
    return {
      id: `virtual-${index + 1}`,
      name: virtualPeerName(index),
      seatId,
      avatarColor: '#8b9d83',
      status: state.status,
      remainingSec: state.remainingSec,
      isVirtual: true,
    };
  });
}
