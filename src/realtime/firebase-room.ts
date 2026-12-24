import {
  get,
  limitToLast,
  onDisconnect,
  onValue,
  push,
  query,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { ensureRoomUser, getFirebaseRuntimeSync } from '../auth/firebase-runtime';
import { allSeatIds, isValidSeatId } from '../domain/seats';
import type { FirebaseWebConfig } from './config';
import { generateRoomCode, hashRoomCode, isValidRoomCode, normalizeRoomCode } from './code';
import { selectRoomKeeper } from './presence';
import {
  MAX_ROOM_MEMBERS,
  ROOM_IDLE_TTL_MS,
  ROOM_MAX_AGE_MS,
  ROOM_REACTION_TTL_MS,
  type CreateResult,
  type JoinResult,
  type PresenceDraft,
  type ReactionKind,
  type RoomEvents,
  type RoomMeta,
  type RoomPeer,
  type RoomReaction,
  type RoomService,
} from './types';

// 방 하나당 lastSeenAt(자동 정리 기준)은 담당자 한 명만 4분마다 갱신한다.
const TOUCH_CHECK_MS = 60_000;
const ROOM_TOUCH_INTERVAL_MS = 4 * 60_000;
// 반응 정리도 담당자 한 명만 1분마다 한다.
const PRUNE_MS = 60_000;

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}
function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function parseMeta(raw: unknown): RoomMeta | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== 'string' || typeof r.hostUid !== 'string' || typeof r.createdAt !== 'number') {
    return null;
  }
  return {
    name: r.name,
    hostUid: r.hostUid,
    locked: r.locked === true,
    createdAt: r.createdAt,
    lastSeenAt: num(r.lastSeenAt, r.createdAt),
  };
}

function parsePeer(uid: string, raw: unknown, receivedAt: number): RoomPeer | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.seatId !== 'string' || !isValidSeatId(r.seatId)) return null;
  const status = r.status === 'focusing' || r.status === 'break' || r.status === 'away' ? r.status : 'away';
  return {
    uid,
    nickname: str(r.nickname, '친구').slice(0, 20),
    avatarColor: str(r.avatarColor, '#8b9d83'),
    lampColor: str(r.lampColor, '#fbbf24'),
    accessory: Math.min(2, Math.max(0, Math.round(num(r.accessory, 0)))),
    seatId: r.seatId,
    status,
    paused: r.paused === true,
    remainingSec: Math.max(0, Math.round(num(r.remainingSec, 0))),
    todayFocusMin: Math.max(0, Math.round(num(r.todayFocusMin, 0))),
    updatedAt: num(r.updatedAt, receivedAt),
    receivedAt,
  };
}

function parseReaction(id: string, raw: unknown): RoomReaction | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind === 'focus' || r.kind === 'break' || r.kind === 'cheer' ? r.kind : null;
  if (!kind || typeof r.uid !== 'string') return null;
  return { id, uid: r.uid, kind, createdAt: num(r.createdAt, 0) };
}

function friendlyError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (/permission|PERMISSION/i.test(code)) return '권한이 없거나 규칙에 막혔어요.';
  if (/network|disconnect|unavailable|offline/i.test(code)) return '네트워크에 연결되어 있지 않아요.';
  if (/operation-not-allowed/i.test(code)) return '익명 로그인이 꺼져 있어 방 기능을 쓸 수 없어요.';
  return '잠시 후 다시 시도해 주세요.';
}

function isPermissionError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : String(error);
  return /permission|PERMISSION/i.test(code);
}

function presenceWrite(me: PresenceDraft): Record<string, unknown> {
  return {
    nickname: me.nickname.slice(0, 20),
    avatarColor: me.avatarColor,
    lampColor: me.lampColor,
    accessory: Math.min(2, Math.max(0, Math.round(me.accessory))),
    seatId: me.seatId,
    status: me.status,
    paused: me.paused === true,
    remainingSec: Math.min(5400, Math.max(0, Math.round(me.remainingSec))),
    todayFocusMin: Math.min(1440, Math.max(0, Math.round(me.todayFocusMin))),
    updatedAt: serverTimestamp(),
  };
}

type ActiveRoom = {
  hash: string;
  code: string;
  seatId: string;
  keeperUid: string | null;
  lastTouchAt: number;
  unsubs: Array<() => void>;
  timers: Array<ReturnType<typeof setInterval>>;
  events: RoomEvents;
};

/**
 * Firebase(익명 인증 + Realtime Database) 기반 방 서비스.
 * Cloud Functions 없이 RTDB 보안 규칙과 클라이언트 정리만으로 동작한다(무료 Spark 호환).
 */
export async function createFirebaseRoomService(_config: FirebaseWebConfig): Promise<RoomService> {
  const runtime = getFirebaseRuntimeSync();
  if (!runtime) throw new Error('not-configured');
  const { db } = runtime;
  // 승인된 교사는 Google 로그인 세션을 그대로 쓰고, 방 코드로 들어온 학생은 익명 세션을 쓴다.
  const uid = await ensureRoomUser(runtime.auth);

  let active: ActiveRoom | null = null;
  let disposed = false;

  const metaRef = (hash: string) => ref(db, `rooms/${hash}/meta`);
  const presenceRoot = (hash: string) => ref(db, `rooms/${hash}/presence`);
  const presenceRef = (hash: string, id: string) => ref(db, `rooms/${hash}/presence/${id}`);
  const seatsRoot = (hash: string) => ref(db, `rooms/${hash}/seats`);
  const seatRef = (hash: string, seatId: string) => ref(db, `rooms/${hash}/seats/${seatId}`);
  const reactionsRoot = (hash: string) => ref(db, `rooms/${hash}/reactions`);
  const roomRoot = (hash: string) => ref(db, `rooms/${hash}`);
  const indexRoot = () => ref(db, 'roomIndex');
  const indexRef = (hash: string) => ref(db, `roomIndex/${hash}`);

  const touchLastSeen = async (hash: string): Promise<boolean> => {
    try {
      await update(ref(db), {
        [`rooms/${hash}/meta/lastSeenAt`]: serverTimestamp(),
        [`roomIndex/${hash}/lastSeenAt`]: serverTimestamp(),
      });
      return true;
    } catch {
      // 오프라인·권한 문제는 다음 확인 주기에 다시 시도
      return false;
    }
  };

  const pruneReactions = async (hash: string): Promise<void> => {
    try {
      const snap = await get(reactionsRoot(hash));
      const value = (snap.val() ?? {}) as Record<string, { createdAt?: unknown }>;
      const cutoff = Date.now() - ROOM_REACTION_TTL_MS - 3000;
      for (const [id, item] of Object.entries(value)) {
        if (num(item?.createdAt, 0) < cutoff) {
          await remove(ref(db, `rooms/${hash}/reactions/${id}`)).catch(() => undefined);
        }
      }
    } catch {
      // 다음 주기에 다시 시도
    }
  };

  const detachActive = (): ActiveRoom | null => {
    const room = active;
    if (!room) return null;
    active = null;
    for (const timer of room.timers) clearInterval(timer);
    for (const unsub of room.unsubs) {
      try {
        unsub();
      } catch {
        // 이미 해지됨
      }
    }
    return room;
  };

  /**
   * 리스너를 떼고 내 접속·좌석을 DB에서 지운다.
   * skipDelete: 방 루트가 곧 사라지는 경우(호스트가 닫기·원격으로 닫힘)에는 이미 없어진
   * 경로에 삭제를 시도하지 않아 권한 경고를 남기지 않는다.
   */
  const leaveActive = async (opts: { skipDelete?: boolean } = {}): Promise<void> => {
    const room = detachActive();
    if (!room) return;
    try {
      await onDisconnect(presenceRef(room.hash, uid)).cancel();
      await onDisconnect(seatRef(room.hash, room.seatId)).cancel();
    } catch {
      // 오프라인이면 이미 끊겼을 수 있다
    }
    if (opts.skipDelete) return;
    await remove(presenceRef(room.hash, uid)).catch(() => undefined);
    await remove(seatRef(room.hash, room.seatId)).catch(() => undefined);
  };

  /** 지금 이 클라이언트가 방 담당자(keeper)일 때만 4분 간격으로 lastSeenAt을 갱신한다. */
  const maybeTouch = (room: ActiveRoom): void => {
    if (disposed || active !== room || room.keeperUid !== uid) return;
    const now = Date.now();
    if (room.lastTouchAt > 0 && now - room.lastTouchAt < ROOM_TOUCH_INTERVAL_MS) return;
    room.lastTouchAt = now;
    void touchLastSeen(room.hash).then((ok) => {
      if (!ok && active === room && room.lastTouchAt === now) room.lastTouchAt = 0;
    });
  };

  const service: RoomService = {
    uid,

    async createRoom(name, _me): Promise<CreateResult> {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = generateRoomCode();
        const hash = await hashRoomCode(code);
        try {
          // 대부분 겹치지 않으므로 미리 읽지 않고 바로 만든다(규칙이 중복 생성을 막는다).
          await set(metaRef(hash), {
            name,
            hostUid: uid,
            locked: false,
            createdAt: serverTimestamp(),
            lastSeenAt: serverTimestamp(),
          });
          try {
            await set(indexRef(hash), { createdAt: serverTimestamp(), lastSeenAt: serverTimestamp() });
          } catch (error) {
            await remove(metaRef(hash)).catch(() => undefined);
            throw error;
          }
          return { ok: true, code };
        } catch (error) {
          if (isPermissionError(error)) {
            const again = await get(metaRef(hash)).catch(() => null);
            if (again?.exists()) continue; // 드문 코드 충돌 → 새 코드로 시도
            return { ok: false, message: friendlyError(error) };
          }
          if (attempt === 4) return { ok: false, message: friendlyError(error) };
        }
      }
      return { ok: false, message: '방 코드를 만들지 못했어요. 다시 시도해 주세요.' };
    },

    async joinRoom(code, me, events): Promise<JoinResult> {
      const normalized = normalizeRoomCode(code);
      if (!isValidRoomCode(normalized)) {
        return { ok: false, reason: 'not-found', message: '6자리 방 코드를 확인해 주세요.' };
      }
      if (active) await leaveActive();
      const hash = await hashRoomCode(normalized);
      try {
        const metaSnap = await get(metaRef(hash));
        const meta = parseMeta(metaSnap.val());
        if (!meta) {
          return {
            ok: false,
            reason: 'not-found',
            message: '그 코드의 방을 찾지 못했어요. 코드를 다시 확인해 주세요.',
          };
        }
        // 잠긴 방은 기존 참여자인지 확인하기 위해 내 presence만 읽는다(열린 방은 읽지 않음).
        if (meta.locked && meta.hostUid !== uid) {
          const ownSnap = await get(presenceRef(hash, uid));
          const own = parsePeer(uid, ownSnap.val(), Date.now());
          if (!own) {
            return { ok: false, reason: 'locked', message: '방이 잠겨 있어요. 선생님께 다시 열어 달라고 해요.' };
          }
        }

        // 좌석 목록 하나만 읽어 빈 자리와 정원을 함께 판단한다(전체 presence 다운로드 제거).
        const seatSnap = await get(seatsRoot(hash));
        const seatValues = (seatSnap.val() ?? {}) as Record<string, unknown>;
        const takenByOthers = (values: Record<string, unknown>) =>
          new Set(
            Object.entries(values)
              .filter(([, v]) => typeof v === 'string' && v !== uid)
              .map(([k]) => k),
          );
        const taken = takenByOthers(seatValues);
        if (taken.size >= MAX_ROOM_MEMBERS) {
          return { ok: false, reason: 'full', message: '방이 가득 찼어요 (최대 24명).' };
        }
        let fallbackSeat = false;
        let candidate: string | null =
          isValidSeatId(me.seatId) && !taken.has(me.seatId) ? me.seatId : null;
        if (!candidate) {
          candidate = allSeatIds().find((seat) => !taken.has(seat)) ?? null;
          fallbackSeat = true;
        }
        let claimed: string | null = null;
        for (let tries = 0; tries < 4 && candidate; tries += 1) {
          const result = await runTransaction(
            seatRef(hash, candidate),
            (current) => (current === null || current === uid ? uid : undefined),
            { applyLocally: false },
          );
          if (result.committed && result.snapshot.val() === uid) {
            claimed = candidate;
            break;
          }
          const fresh = ((await get(seatsRoot(hash))).val() as Record<string, unknown> | null) ?? {};
          const nextTaken = takenByOthers(fresh);
          candidate = allSeatIds().find((seat) => !nextTaken.has(seat)) ?? null;
          fallbackSeat = true;
        }
        if (!claimed) {
          return { ok: false, reason: 'seat-taken', message: '빈 자리가 없어요. 잠시 후 다시 시도해 주세요.' };
        }

        // 이전 세션에서 남은 내 다른 좌석이 있으면 정리
        for (const [seatId, value] of Object.entries(seatValues)) {
          if (value === uid && seatId !== claimed) {
            await remove(seatRef(hash, seatId)).catch(() => undefined);
          }
        }

        await onDisconnect(presenceRef(hash, uid)).remove();
        await onDisconnect(seatRef(hash, claimed)).remove();
        try {
          await set(presenceRef(hash, uid), presenceWrite({ ...me, seatId: claimed }));
        } catch (error) {
          await remove(seatRef(hash, claimed)).catch(() => undefined);
          if (isPermissionError(error)) {
            const again = parseMeta((await get(metaRef(hash)).catch(() => null))?.val());
            if (again?.locked && again.hostUid !== uid) {
              return { ok: false, reason: 'locked', message: '방이 잠겨 있어요. 선생님께 다시 열어 달라고 해요.' };
            }
          }
          return { ok: false, reason: 'error', message: friendlyError(error) };
        }

        const room: ActiveRoom = {
          hash,
          code: normalized,
          seatId: claimed,
          keeperUid: null,
          lastTouchAt: 0,
          unsubs: [],
          timers: [],
          events,
        };
        active = room;

        // 구독 콜백이 joinRoom 반환 전에 불려 콜백에서 방을 못 찾는 일이 없도록 다음 틱에 붙인다.
        setTimeout(() => {
          if (active !== room || disposed) return;
          room.unsubs.push(
            onValue(metaRef(hash), (snap) => {
              if (active !== room) return;
              room.events.onMeta(parseMeta(snap.val()));
            }),
          );
          room.unsubs.push(
            onValue(presenceRoot(hash), (snap) => {
              if (active !== room) return;
              const value = (snap.val() ?? {}) as Record<string, unknown>;
              const receivedAt = Date.now();
              const statuses: Record<string, string> = {};
              const peers: RoomPeer[] = [];
              for (const [key, raw] of Object.entries(value)) {
                const peer = parsePeer(key, raw, receivedAt);
                if (!peer) continue;
                statuses[key] = peer.status;
                if (key === uid) continue;
                peers.push(peer);
              }
              const keeper = selectRoomKeeper(meta.hostUid, statuses);
              room.keeperUid = keeper;
              if (keeper === uid) maybeTouch(room);
              room.events.onPeers(peers);
            }),
          );
          room.unsubs.push(
            onValue(query(reactionsRoot(hash), limitToLast(12)), (snap) => {
              if (active !== room) return;
              const value = (snap.val() ?? {}) as Record<string, unknown>;
              const list: RoomReaction[] = [];
              for (const [id, raw] of Object.entries(value)) {
                const reaction = parseReaction(id, raw);
                if (reaction) list.push(reaction);
              }
              list.sort((a, b) => a.createdAt - b.createdAt);
              room.events.onReactions(list);
            }),
          );
          room.unsubs.push(
            onValue(ref(db, '.info/connected'), (snap) => {
              if (active !== room) return;
              room.events.onConnection(snap.val() === true);
            }),
          );
          room.timers.push(
            setInterval(() => {
              if (active === room) maybeTouch(room);
            }, TOUCH_CHECK_MS),
          );
          room.timers.push(
            setInterval(() => {
              if (active === room && room.keeperUid === uid) void pruneReactions(hash);
            }, PRUNE_MS),
          );
        }, 0);

        return { ok: true, code: normalized, seatId: claimed, fallbackSeat, meta };
      } catch (error) {
        return { ok: false, reason: 'error', message: friendlyError(error) };
      }
    },

    async leaveRoom(options?: { remote?: boolean }): Promise<void> {
      await leaveActive({ skipDelete: options?.remote === true });
    },

    async updatePresence(me: PresenceDraft): Promise<void> {
      const room = active;
      if (!room || disposed) return;
      try {
        await set(presenceRef(room.hash, uid), presenceWrite({ ...me, seatId: room.seatId }));
      } catch {
        // 오프라인 동안에는 다음 하트비트/재연결에서 다시 보낸다
      }
    },

    async sendReaction(kind: ReactionKind): Promise<void> {
      const room = active;
      if (!room) return;
      await push(reactionsRoot(room.hash), {
        uid,
        kind,
        createdAt: serverTimestamp(),
      });
    },

    async setLocked(locked: boolean): Promise<void> {
      const room = active;
      if (!room) return;
      await update(metaRef(room.hash), { locked });
    },

    async closeRoom(): Promise<void> {
      const room = active;
      if (!room) return;
      // 방 루트를 지우면 내 presence·seat 삭제는 규칙상 거부되므로 먼저 리스너만 떼고 루트째 지운다.
      await leaveActive({ skipDelete: true });
      await remove(indexRef(room.hash)).catch(() => undefined);
      await remove(roomRoot(room.hash));
    },

    async cleanupExpired(): Promise<void> {
      try {
        const snap = await get(indexRoot());
        const value = (snap.val() ?? {}) as Record<string, { createdAt?: unknown; lastSeenAt?: unknown }>;
        const now = Date.now();
        for (const [hash, entry] of Object.entries(value)) {
          const lastSeen = num(entry?.lastSeenAt, 0);
          const createdAt = num(entry?.createdAt, 0);
          const idleExpired = now - lastSeen > ROOM_IDLE_TTL_MS + 5000;
          const ageExpired = now - createdAt > ROOM_MAX_AGE_MS + 5000;
          if (!idleExpired && !ageExpired) continue;
          await remove(roomRoot(hash)).catch(() => undefined);
          await remove(indexRef(hash)).catch(() => undefined);
        }
      } catch {
        // 오프라인이거나 규칙에 막히면 다음 주기에 다시
      }
    },

    dispose(): void {
      disposed = true;
      void leaveActive();
    },
  };

  return service;
}
