import { describe, expect, it } from 'vitest';
import {
  buildVirtualPeers,
  CYCLE_MIN,
  FOCUS_A_MIN,
  peerStateAt,
  VIRTUAL_PEER_COUNT,
} from '../../src/data/virtual-peers';
import { allSeatIds } from '../../src/domain/seats';

const MIN = 60_000;
const MIDNIGHT = new Date(2026, 11, 23, 0, 0, 0).getTime();
/** 사이클 위치가 0이 되는 시각(에폭 분이 50의 배수) */
const T0 = MIDNIGHT + (((50 - (Math.floor(MIDNIGHT / MIN) % 50)) % 50) * MIN);

describe('virtual-peers: 상태 순환', () => {
  it('사이클 시작(0분)은 25분 집중으로 남은 시간이 25분이다', () => {
    const s = peerStateAt(0, T0);
    expect(s).toEqual({ status: 'focusing', remainingSec: 25 * 60 });
  });

  it('24분 59초에는 집중 1초가 남는다', () => {
    const s = peerStateAt(0, T0 + 24 * MIN + 59_000);
    expect(s).toEqual({ status: 'focusing', remainingSec: 1 });
  });

  it('25분부터 30분 전까지는 5분 휴식이다', () => {
    expect(peerStateAt(0, T0 + 25 * MIN)).toEqual({ status: 'break', remainingSec: 5 * 60 });
    expect(peerStateAt(0, T0 + 29 * MIN + 59_000)).toEqual({ status: 'break', remainingSec: 1 });
  });

  it('30분부터 50분 전까지는 20분 집중이다', () => {
    expect(peerStateAt(0, T0 + 30 * MIN)).toEqual({ status: 'focusing', remainingSec: 20 * 60 });
    expect(peerStateAt(0, T0 + 49 * MIN + 59_000)).toEqual({ status: 'focusing', remainingSec: 1 });
  });

  it('50분이 지나면 다시 25분 집중으로 돌아온다', () => {
    expect(peerStateAt(0, T0 + CYCLE_MIN * MIN)).toEqual({ status: 'focusing', remainingSec: 25 * 60 });
  });

  it('오프셋이 다르면 같은 시각에도 상태가 다르다', () => {
    const at = T0 + (FOCUS_A_MIN + 1) * MIN; // 26분
    expect(peerStateAt(0, at).status).toBe('break');
    expect(peerStateAt(8, at).status).toBe('focusing'); // 34분 위치 → 두 번째 집중
  });

  it('남은 시간은 1초 뒤 1초 줄어든다', () => {
    const a = peerStateAt(0, T0 + 10 * MIN);
    const b = peerStateAt(0, T0 + 10 * MIN + 1000);
    expect(a.remainingSec - b.remainingSec).toBe(1);
  });
});

describe('virtual-peers: 좌석 배정', () => {
  it('내 좌석을 제외한 빈 자리 6곳에 배치한다', () => {
    const peers = buildVirtualPeers(T0, 'r0c0');
    expect(peers).toHaveLength(VIRTUAL_PEER_COUNT);
    const seats = new Set(peers.map((p) => p.seatId));
    expect(seats.size).toBe(6);
    expect(seats.has('r0c0')).toBe(false);
    for (const id of seats) expect(allSeatIds()).toContain(id);
  });

  it('이미 앉은 실제 참여자 좌석도 피한다', () => {
    const peers = buildVirtualPeers(T0, null, ['r0c0', 'r3c5', 'r1c2']);
    const seats = new Set(peers.map((p) => p.seatId));
    expect(seats.has('r0c0')).toBe(false);
    expect(seats.has('r3c5')).toBe(false);
    expect(seats.has('r1c2')).toBe(false);
  });

  it('같은 날에는 좌석 배정이 고정된다', () => {
    const a = buildVirtualPeers(T0 + 1 * 60 * MIN, 'r2c4').map((p) => p.seatId);
    const b = buildVirtualPeers(T0 + 20 * 60 * MIN, 'r2c4').map((p) => p.seatId);
    expect(a).toEqual(b);
  });

  it('이름은 연습 친구 1~6이고 가상 친구로 표시된다', () => {
    const peers = buildVirtualPeers(T0, null);
    expect(peers.map((p) => p.name)).toEqual([
      '연습 친구 1',
      '연습 친구 2',
      '연습 친구 3',
      '연습 친구 4',
      '연습 친구 5',
      '연습 친구 6',
    ]);
    expect(peers.every((p) => p.isVirtual)).toBe(true);
    expect(peers.every((p) => !p.isMe)).toBe(true);
  });
});
