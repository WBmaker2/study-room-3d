import { buildVirtualPeers } from '../data/virtual-peers';
import { allSeatIds } from '../domain/seats';
import { remainingMs } from '../domain/timer';
import { effectiveRemainingSec } from '../realtime/presence';
import type { ScenePeer, SceneStatus } from '../scene/scene';
import type { AppState } from './store';

export type SeatOccupant = {
  seatId: string;
  name: string;
  avatarColor: string;
  isVirtual: boolean;
  isMe: boolean;
  accessory: number;
  status: SceneStatus;
  statusLabel: string;
  remainingSec: number;
};

/** 내 타이머 상태를 자리 표시용 상태로 바꾼다. */
export function mySeatState(
  state: AppState,
  now: number,
): { status: SceneStatus; statusLabel: string; remainingSec: number } {
  const active = state.active;
  if (!active) return { status: 'idle', statusLabel: '준비됨', remainingSec: 0 };
  const sec = Math.ceil(remainingMs(active, now) / 1000);
  switch (active.state) {
    case 'focusing':
      return { status: 'focusing', statusLabel: '집중 중', remainingSec: sec };
    case 'paused':
      return { status: 'focusing', statusLabel: '일시정지', remainingSec: sec };
    case 'break':
      return { status: 'break', statusLabel: '휴식 중', remainingSec: sec };
    case 'breakPaused':
      return { status: 'break', statusLabel: '휴식 일시정지', remainingSec: sec };
  }
}

/**
 * 24개 자리의 점유자(나 + 실제 참여자 + 연습 친구)를 만든다.
 * 실제 참여자가 있으면 그 수만큼 연습 친구를 줄이고(0명이면 6명), 실제 참여자 좌석을 피해 채운다.
 */
export function buildSeatOccupants(state: AppState, now: number): Map<string, SeatOccupant> {
  const map = new Map<string, SeatOccupant>();
  const mySeat = state.profile?.seatId ?? null;

  const room = state.room;
  const realPeers = room && room.connection === 'online' ? room.peers : [];
  const realSeats = new Set<string>();
  for (const peer of realPeers) {
    if (peer.seatId === mySeat || realSeats.has(peer.seatId)) continue;
    realSeats.add(peer.seatId);
    map.set(peer.seatId, {
      seatId: peer.seatId,
      name: peer.nickname,
      avatarColor: peer.avatarColor,
      isVirtual: false,
      isMe: false,
      accessory: peer.accessory ?? 0,
      status: peer.status,
      statusLabel:
        peer.status === 'focusing'
          ? peer.paused
            ? '일시정지'
            : '집중 중'
          : peer.status === 'break'
            ? peer.paused
              ? '휴식 일시정지'
              : '휴식 중'
            : '자리 비움',
      remainingSec: effectiveRemainingSec(peer, now),
    });
  }

  const virtualCount = realSeats.size === 0 ? 6 : Math.max(0, 6 - realSeats.size);
  for (const peer of buildVirtualPeers(now, mySeat, realSeats, virtualCount)) {
    const peerNumber = Number(peer.id.split('-')[1] ?? '1') || 1;
    map.set(peer.seatId, {
      seatId: peer.seatId,
      name: peer.name,
      avatarColor: peer.avatarColor,
      isVirtual: true,
      isMe: false,
      accessory: (peerNumber - 1) % 3,
      status: peer.status,
      statusLabel: peer.status === 'focusing' ? '집중 중' : '휴식 중',
      remainingSec: peer.remainingSec,
    });
  }

  if (mySeat && state.profile) {
    const mine = mySeatState(state, now);
    map.set(mySeat, {
      seatId: mySeat,
      name: state.profile.nickname,
      avatarColor: state.profile.avatarColor,
      isVirtual: false,
      isMe: true,
      accessory: state.profile.accessory ?? 0,
      status: mine.status,
      statusLabel: mine.statusLabel,
      remainingSec: mine.remainingSec,
    });
  }
  return map;
}

export function toScenePeers(occupants: Map<string, SeatOccupant>): ScenePeer[] {
  return [...occupants.values()].map((o) => ({
    seatId: o.seatId,
    name: o.name,
    avatarColor: o.avatarColor,
    status: o.status,
    statusLabel: o.statusLabel,
    remainingSec: o.remainingSec,
    isVirtual: o.isVirtual,
    isMe: o.isMe,
    accessory: o.accessory,
  }));
}

/** 좌석 순서(행 우선)에서 첫 빈 자리 */
export function firstEmptySeat(occupants: Map<string, SeatOccupant>): string | null {
  for (const id of allSeatIds()) {
    if (!occupants.has(id)) return id;
  }
  return null;
}
