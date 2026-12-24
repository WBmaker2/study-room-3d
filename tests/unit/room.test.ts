import { describe, expect, it } from 'vitest';
import { buildSeatOccupants } from '../../src/app/selectors';
import { emptyState, type AppState } from '../../src/app/store';
import { pause, startFocus } from '../../src/domain/timer';
import type { Profile, Session } from '../../src/domain/types';
import {
  ROOM_CODE_ALPHABET,
  generateRoomCode,
  hashRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  normalizeRoomName,
  validateRoomName,
} from '../../src/realtime/code';
import {
  buildMyPresence,
  effectiveRemainingSec,
  presenceChangeSignature,
  presenceSignature,
  selectRoomKeeper,
} from '../../src/realtime/presence';
import type { RoomPeer, RoomUiState } from '../../src/realtime/types';

const T0 = new Date(2026, 11, 24, 19, 0, 0).getTime();
const MIN = 60_000;

const profile: Profile = {
  nickname: '초록고래',
  avatarColor: '#3b82f6',
  lampColor: '#fbbf24',
  accessory: 1,
  seatId: 'r3c5',
  viewMode: '2d',
};

function stateWith(overrides: Partial<AppState> = {}): AppState {
  return { ...emptyState(), profile, screen: 'classroom', ...overrides };
}

function peer(overrides: Partial<RoomPeer> = {}): RoomPeer {
  return {
    uid: 'uid-peer',
    nickname: '친구하나',
    avatarColor: '#22c55e',
    lampColor: '#6ee7b7',
    accessory: 2,
    seatId: 'r0c0',
    status: 'focusing',
    paused: false,
    remainingSec: 120,
    todayFocusMin: 50,
    updatedAt: T0,
    receivedAt: T0,
    ...overrides,
  };
}

function roomWith(peers: RoomPeer[], connection: 'online' | 'offline' = 'online'): RoomUiState {
  return {
    code: 'ABC234',
    meta: { name: '테스트 방', hostUid: 'uid-me', locked: false, createdAt: T0, lastSeenAt: T0 },
    myUid: 'uid-me',
    peers,
    reactions: [],
    connection,
    seatId: 'r3c5',
  };
}

describe('room code: 생성·정규화·검증', () => {
  it('혼동 문자 O·0·I·1을 뺀 6자리 코드를 만든다', () => {
    for (let i = 0; i < 60; i += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(6);
      expect(isValidRoomCode(code)).toBe(true);
      for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch);
      expect(/[O0I1]/.test(code)).toBe(false);
    }
  });

  it('소문자·공백·허용되지 않는 문자를 정리한다', () => {
    expect(normalizeRoomCode(' ab c-2 3 4 ')).toBe('ABC234');
    expect(normalizeRoomCode('o0i1ab')).toBe('AB');
    expect(normalizeRoomCode('ABCDEFGH')).toBe('ABCDEF');
    expect(isValidRoomCode('abc234')).toBe(false);
    expect(isValidRoomCode('ABC23')).toBe(false);
  });

  it('코드 해시는 64자리 16진수이고 코드마다 다르다', async () => {
    const a = await hashRoomCode('ABC234');
    const b = await hashRoomCode('ABC234');
    const c = await hashRoomCode('ABC235');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('room name: 검증', () => {
  it('2~30자 방 이름을 허용하고 정리한다', () => {
    expect(validateRoomName('  2학년 3반   자습실  ')).toEqual({ ok: true, value: '2학년 3반 자습실' });
    expect(normalizeRoomName('가'.repeat(40)).length).toBe(30);
  });

  it('너무 짧거나 기호만 있거나 같은 글자만 반복하면 거부한다', () => {
    expect(validateRoomName('가').ok).toBe(false);
    expect(validateRoomName('가'.repeat(31)).ok).toBe(false);
    expect(validateRoomName('!!!').ok).toBe(false);
    expect(validateRoomName('ㅋㅋㅋㅋㅋㅋㅋ').ok).toBe(false);
  });
});

describe('presence: 남은 시간 보간과 내 상태 계산', () => {
  it('받은 시각 이후 흐른 만큼 남은 초를 줄이고, 자리 비움이면 0이다', () => {
    const base = { status: 'focusing' as const, remainingSec: 120, receivedAt: T0 };
    expect(effectiveRemainingSec(base, T0)).toBe(120);
    expect(effectiveRemainingSec(base, T0 + 30_000)).toBe(90);
    expect(effectiveRemainingSec(base, T0 + 10 * MIN)).toBe(0);
    expect(effectiveRemainingSec({ ...base, status: 'away' }, T0)).toBe(0);
    expect(effectiveRemainingSec({ status: 'break', remainingSec: 60 }, T0 + 5000)).toBe(60);
    // 일시정지 중이면 시간이 흘러도 줄지 않는다
    expect(effectiveRemainingSec({ ...base, paused: true }, T0 + 30_000)).toBe(120);
    expect(effectiveRemainingSec({ status: 'break', paused: true, remainingSec: 60, receivedAt: T0 }, T0 + 30_000)).toBe(60);
  });

  it('타이머가 없거나 자리 비움이면 away로 보낸다', () => {
    const idle = buildMyPresence(stateWith(), T0, { hidden: false, idleMs: 0 });
    expect(idle).toMatchObject({ status: 'away', remainingSec: 0, seatId: 'r3c5', accessory: 1 });
  });

  it('집중·휴식·일시정지 상태를 presence로 옮긴다', () => {
    const focusing = startFocus(T0, 25);
    const s = stateWith({ active: focusing });
    expect(buildMyPresence(s, T0 + 5 * MIN, { hidden: false, idleMs: 0 })).toMatchObject({
      status: 'focusing',
      remainingSec: 20 * 60,
    });
    const paused = pause(focusing, T0 + 5 * MIN);
    expect(buildMyPresence(stateWith({ active: paused }), T0 + 30 * MIN, { hidden: false, idleMs: 0 })).toMatchObject({
      status: 'focusing',
      remainingSec: 20 * 60,
    });
  });

  it('탭이 숨겨지거나 60초 넘게 입력이 없으면 away', () => {
    const s = stateWith({ active: startFocus(T0, 25) });
    expect(buildMyPresence(s, T0 + MIN, { hidden: true, idleMs: 0 })?.status).toBe('away');
    expect(buildMyPresence(s, T0 + MIN, { hidden: false, idleMs: 60_000 })?.status).toBe('away');
    expect(buildMyPresence(s, T0 + MIN, { hidden: false, idleMs: 59_000 })?.status).toBe('focusing');
  });

  it('오늘 완료·미완료 기록의 분을 todayFocusMin으로 보낸다', () => {
    const completed: Session = {
      id: 's1',
      date: '2026-12-24',
      startedAt: T0 - 30 * MIN,
      endedAt: T0 - 5 * MIN,
      plannedMin: 25,
      focusMin: 25,
      completed: true,
      mode: 'focus',
    };
    const partial: Session = { ...completed, id: 's2', focusMin: 10, completed: false };
    const s = stateWith({ sessions: [completed, partial] });
    expect(buildMyPresence(s, T0, { hidden: false, idleMs: 0 })?.todayFocusMin).toBe(35);
  });

  it('presenceSignature는 상태·남은 시간·좌석이 바뀌면 달라진다', () => {
    const s = stateWith({ active: startFocus(T0, 25) });
    const a = buildMyPresence(s, T0, { hidden: false, idleMs: 0 });
    const b = buildMyPresence(s, T0 + 1000, { hidden: false, idleMs: 0 });
    const c = buildMyPresence(stateWith(), T0, { hidden: false, idleMs: 0 });
    expect(presenceSignature(a)).not.toBe(presenceSignature(b));
    expect(presenceSignature(a)).not.toBe(presenceSignature(c));
  });

  it('presenceChangeSignature는 남은 시간 초 변화만으로는 달라지지 않는다', () => {
    const s = stateWith({ active: startFocus(T0, 25) });
    const a = buildMyPresence(s, T0, { hidden: false, idleMs: 0 });
    const b = buildMyPresence(s, T0 + 3000, { hidden: false, idleMs: 0 });
    expect(presenceChangeSignature(a)).toBe(presenceChangeSignature(b));
    expect(presenceChangeSignature(null)).toBe('');
    const away = buildMyPresence(s, T0, { hidden: true, idleMs: 0 });
    const awayIdle = buildMyPresence(stateWith(), T0, { hidden: false, idleMs: 0 });
    expect(presenceChangeSignature(a)).not.toBe(presenceChangeSignature(away));
    expect(presenceChangeSignature(away)).toBe(presenceChangeSignature(awayIdle));
  });

  it('presenceChangeSignature는 상태·좌석·꾸미기·오늘 집중이 바뀌면 달라진다', () => {
    const base = stateWith().profile!;
    const s = stateWith({
      active: startFocus(T0, 25),
      profile: { ...base, seatId: 'r0c0', accessory: 1 },
    });
    const a = buildMyPresence(s, T0, { hidden: false, idleMs: 0 });
    const moved = buildMyPresence(
      { ...s, profile: { ...base, seatId: 'r0c1', accessory: 1 } },
      T0,
      { hidden: false, idleMs: 0 },
    );
    const accessorized = buildMyPresence(
      { ...s, profile: { ...base, seatId: 'r0c0', accessory: 2 } },
      T0,
      { hidden: false, idleMs: 0 },
    );
    const paused = pause(startFocus(T0, 25), T0 + 1000);
    const pausedDraft = buildMyPresence(stateWith({ active: paused }), T0 + 1000, {
      hidden: false,
      idleMs: 0,
    });
    expect(presenceChangeSignature(a)).not.toBe(presenceChangeSignature(moved));
    expect(presenceChangeSignature(a)).not.toBe(presenceChangeSignature(accessorized));
    expect(presenceChangeSignature(a)).not.toBe(presenceChangeSignature(pausedDraft));
    const completed: Session = {
      id: 's1',
      date: '2026-12-24',
      startedAt: T0 - 30 * MIN,
      endedAt: T0 - 5 * MIN,
      plannedMin: 25,
      focusMin: 30,
      completed: true,
      mode: 'focus',
    };
    const withSession = buildMyPresence(stateWith({ sessions: [completed], active: startFocus(T0, 25) }), T0, {
      hidden: false,
      idleMs: 0,
    });
    expect(presenceChangeSignature(a)).not.toBe(presenceChangeSignature(withSession));
  });
});

describe('presence: 방 담당자(keeper) 선택', () => {
  it('호스트가 활동 중이면 호스트가 담당한다', () => {
    expect(
      selectRoomKeeper('host', { host: 'focusing', a: 'focusing', b: 'away' }),
    ).toBe('host');
  });

  it('호스트가 자리 비움이거나 없으면 활동 중인 참여자 중 uid가 가장 작은 사람이 맡는다', () => {
    expect(selectRoomKeeper('host', { host: 'away', b: 'focusing', a: 'break' })).toBe('a');
    expect(selectRoomKeeper('host', { c: 'focusing', b: 'focusing' })).toBe('b');
    expect(selectRoomKeeper('host', { host: 'away', z: 'focusing' })).toBe('z');
  });

  it('모두 자리 비움이면 호스트가 맡고, 아무도 없으면 null이다', () => {
    expect(selectRoomKeeper('host', { host: 'away', a: 'away' })).toBe('host');
    expect(selectRoomKeeper('host', { a: 'away', b: 'away' })).toBe('a');
    expect(selectRoomKeeper('host', {})).toBeNull();
  });
});

describe('selectors: 실제 참여자와 연습 친구 섞기', () => {
  it('방에 실제 참여자가 있으면 그 사람이 앉고 연습 친구 수가 줄어든다', () => {
    const state = stateWith({ room: roomWith([peer()]) });
    const occupants = buildSeatOccupants(state, T0 + 10_000);
    const real = occupants.get('r0c0');
    expect(real).toMatchObject({
      name: '친구하나',
      isVirtual: false,
      isMe: false,
      accessory: 2,
      status: 'focusing',
      statusLabel: '집중 중',
      remainingSec: 110,
    });
    const virtuals = [...occupants.values()].filter((o) => o.isVirtual);
    expect(virtuals).toHaveLength(5); // 6 - 실제 1명
    expect(occupants.get('r3c5')?.isMe).toBe(true);
    expect(virtuals.some((o) => o.seatId === 'r0c0')).toBe(false);
  });

  it('일시정지 중인 참여자는 시간이 흐르지 않고 일시정지로 표시된다', () => {
    const state = stateWith({ room: roomWith([peer({ paused: true, status: 'focusing', remainingSec: 120 })]) });
    const occ = buildSeatOccupants(state, T0 + 60_000).get('r0c0');
    expect(occ).toMatchObject({ statusLabel: '일시정지', remainingSec: 120 });
    const breakPaused = buildSeatOccupants(
      stateWith({ room: roomWith([peer({ uid: 'bp', seatId: 'r0c1', paused: true, status: 'break', remainingSec: 60 })]) }),
      T0 + 60_000,
    ).get('r0c1');
    expect(breakPaused).toMatchObject({ statusLabel: '휴식 일시정지', remainingSec: 60 });
  });

  it('자리 비움 참여자는 "자리 비움"으로 표시하고 남은 시간이 0이다', () => {
    const guests = [
      peer({ uid: 'a', seatId: 'r0c0' }),
      peer({ uid: 'b', seatId: 'r0c1', status: 'break', remainingSec: 300 }),
      peer({ uid: 'c', seatId: 'r0c2', status: 'away', nickname: '잠깐외출' }),
    ];
    const occupants = buildSeatOccupants(stateWith({ room: roomWith(guests) }), T0);
    expect(occupants.get('r0c1')).toMatchObject({ statusLabel: '휴식 중', remainingSec: 300 });
    expect(occupants.get('r0c2')).toMatchObject({ statusLabel: '자리 비움', remainingSec: 0 });
    expect([...occupants.values()].filter((o) => o.isVirtual)).toHaveLength(3);
  });

  it('방 연결이 끊기면 실제 참여자를 숨기고 연습 친구 6명으로 돌아간다', () => {
    const offline = stateWith({ room: roomWith([peer(), peer({ uid: 'b', seatId: 'r0c1' })], 'offline') });
    const occupants = buildSeatOccupants(offline, T0);
    expect(occupants.get('r0c0')?.isVirtual ?? true).toBe(true);
    expect([...occupants.values()].filter((o) => !o.isVirtual && !o.isMe)).toHaveLength(0);
    expect([...occupants.values()].filter((o) => o.isVirtual)).toHaveLength(6);
  });

  it('실제 참여자가 6명 이상이면 연습 친구는 보이지 않는다', () => {
    const seats = ['r0c0', 'r0c1', 'r0c2', 'r0c3', 'r0c4', 'r0c5', 'r1c0'];
    const guests = seats.map((seatId, i) => peer({ uid: `u${i}`, seatId, nickname: `친구${i}` }));
    const occupants = buildSeatOccupants(stateWith({ room: roomWith(guests) }), T0);
    expect([...occupants.values()].filter((o) => o.isVirtual)).toHaveLength(0);
    expect([...occupants.values()].filter((o) => !o.isVirtual)).toHaveLength(8); // 7명 + 나
  });
});
