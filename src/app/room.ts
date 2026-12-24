import { seatLabel } from '../domain/seats';
import { isRealtimeConfigured } from '../realtime/config';
import { isValidRoomCode, normalizeRoomCode, validateRoomName } from '../realtime/code';
import { buildMyPresence, presenceChangeSignature } from '../realtime/presence';
import {
  ROOM_REACTION_COOLDOWN_MS,
  type CreateResult,
  type JoinResult,
  type ReactionKind,
  type RoomEvents,
  type RoomMeta,
  type RoomPeer,
  type RoomReaction,
  type RoomService,
  type RoomUiState,
} from '../realtime/types';
import type { AppController } from './controller';
import type { AppState } from './store';

const ROOM_SESSION_KEY = 'mogaksil:room:v1';
// 20초마다 상태를 점검하지만, 서버에는 의미 있게 바뀌었거나 5분이 지났을 때만 쓴다.
const PRESENCE_CHECK_MS = 20_000;
const PRESENCE_REFRESH_MS = 5 * 60_000;
// 만료 방 정리는 교사 화면에서만 10분마다 한다(학생 입장마다 전체 목록을 읽지 않게).
const CLEANUP_INTERVAL_MS = 10 * 60_000;

type ActiveSession = {
  token: number;
  code: string;
  uid: string;
  seatId: string;
  offline: boolean;
  events: RoomEvents;
};

let controllerRef: AppController | null = null;
let service: RoomService | null = null;
let servicePromise: Promise<RoomService> | null = null;
let activeSession: ActiveSession | null = null;
let sessionSeq = 0;
let lifecycleAttached = false;
let presenceTimer: ReturnType<typeof setInterval> | null = null;
let cleanupTimer: ReturnType<typeof setInterval> | null = null;
let publishTimer: ReturnType<typeof setTimeout> | null = null;
let lastActivity = Date.now();
let lastSignature = '';
let lastPresenceWriteAt = 0;
let pendingForce = false;
let lastReactionAt = 0;
let joining = false;
let pendingJoinCode: string | null = null;
let autoJoinTried = false;

function errorText(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : String(error);
  if (/not-configured/i.test(code)) return '지금은 방 기능을 쓸 수 없어요. Firebase 설정이 필요해요.';
  if (/operation-not-allowed/i.test(code)) {
    return '이 프로젝트에서 익명 로그인이 꺼져 있어 방을 쓸 수 없어요.';
  }
  if (/network|offline|disconnected|unavailable/i.test(code)) {
    return '네트워크에 연결되어 있지 않아 방을 준비하지 못했어요.';
  }
  if (/permission/i.test(code)) return '권한이 없어 방 기능을 쓸 수 없어요.';
  return '실시간 방을 준비하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

async function ensureService(): Promise<RoomService> {
  if (service) return service;
  if (!servicePromise) {
    servicePromise = (async () => {
      if (!isRealtimeConfigured()) throw new Error('not-configured');
      const mod = await import('../realtime/firebase-room');
      const config = (await import('../realtime/config')).getFirebaseConfig();
      if (!config) throw new Error('not-configured');
      const created = await mod.createFirebaseRoomService(config);
      service = created;
      return created;
    })().catch((error) => {
      servicePromise = null;
      throw error;
    });
  }
  return servicePromise;
}

function markActivity(): void {
  lastActivity = Date.now();
}

function emitPresence(force = false): void {
  const controller = controllerRef;
  const svc = service;
  const session = activeSession;
  if (!controller || !svc || !session) return;
  const state = controller.store.getState();
  const room = state.room;
  if (!room || room.connection !== 'online') return;
  const now = Date.now();
  const draft = buildMyPresence(state, now, { hidden: document.hidden, idleMs: now - lastActivity });
  if (!draft) return;
  // 남은 시간(초) 변화는 상대가 받은 시각 이후 스스로 줄여 계산하므로 쓰기 판단에서 뺀다.
  const signature = presenceChangeSignature(draft);
  const changed = signature !== lastSignature;
  const dueRefresh = draft.status !== 'away' && now - lastPresenceWriteAt >= PRESENCE_REFRESH_MS;
  if (!force && !changed && !dueRefresh) return;
  lastSignature = signature;
  lastPresenceWriteAt = now;
  void svc.updatePresence(draft);
}

/** force: 타이머 시작·일시정지·재개·종료처럼 상태 전환을 바로 알려야 할 때 */
function schedulePublish(delay = 250, force = false): void {
  if (force) pendingForce = true;
  if (publishTimer !== null) return;
  publishTimer = setTimeout(() => {
    publishTimer = null;
    const shouldForce = pendingForce;
    pendingForce = false;
    emitPresence(shouldForce);
  }, delay);
}

function clearSessionLocal(toastMessage?: string, removeSaved = true): void {
  activeSession = null;
  sessionSeq += 1;
  if (publishTimer !== null) {
    clearTimeout(publishTimer);
    publishTimer = null;
  }
  lastSignature = '';
  lastPresenceWriteAt = 0;
  pendingForce = false;
  const controller = controllerRef;
  if (controller?.store.getState().room) controller.store.setState({ room: null });
  if (removeSaved) {
    try {
      sessionStorage.removeItem(ROOM_SESSION_KEY);
    } catch {
      // ignore
    }
  }
  if (toastMessage && controller) {
    controller.showToast(toastMessage);
    controller.announce(toastMessage);
  }
}

function createEvents(session: ActiveSession): RoomEvents {
  const getController = (): AppController | null => controllerRef;
  return {
    onMeta(meta: RoomMeta | null) {
      if (activeSession !== session) return;
      const controller = getController();
      const room = controller?.store.getState().room;
      if (!controller || !room) return;
      if (!meta) {
        void handleRemoteClose(session);
        return;
      }
      if (
        room.meta.name !== meta.name ||
        room.meta.locked !== meta.locked ||
        room.meta.hostUid !== meta.hostUid ||
        room.meta.createdAt !== meta.createdAt ||
        room.meta.lastSeenAt !== meta.lastSeenAt
      ) {
        controller.store.setState({ room: { ...room, meta } });
      }
    },
    onPeers(peers: RoomPeer[]) {
      if (activeSession !== session) return;
      const controller = getController();
      const room = controller?.store.getState().room;
      if (controller && room) controller.store.setState({ room: { ...room, peers } });
    },
    onReactions(reactions: RoomReaction[]) {
      if (activeSession !== session) return;
      const controller = getController();
      const room = controller?.store.getState().room;
      if (controller && room) controller.store.setState({ room: { ...room, reactions } });
    },
    onConnection(online: boolean) {
      if (activeSession !== session) return;
      const controller = getController();
      const room = controller?.store.getState().room;
      if (!controller || !room) return;
      if (!online) {
        if (!session.offline) {
          session.offline = true;
          controller.store.setState({ room: { ...room, connection: 'offline' } });
          controller.showToast('연결이 끊겨 혼자 모드로 계속해요. 타이머는 그대로 이어져요.');
          controller.announce('연결이 끊겨 혼자 모드로 계속해요.');
        }
        return;
      }
      if (session.offline) {
        session.offline = false;
        void rejoinSession(session);
      } else if (room.connection !== 'online') {
        controller.store.setState({ room: { ...room, connection: 'online' } });
      }
    },
  };
}

async function handleRemoteClose(session: ActiveSession): Promise<void> {
  if (activeSession !== session) return;
  clearSessionLocal('방이 닫혀서 혼자 모드로 이어서 공부해요.');
  try {
    // 방 루트가 이미 지워졌으므로 내 접속·좌석 삭제는 시도하지 않고 리스너만 뗀다
    await service?.leaveRoom({ remote: true });
  } catch {
    // 이미 정리됨
  }
}

async function joinInternal(
  svc: RoomService,
  code: string,
  opts: { silent?: boolean } = {},
): Promise<JoinResult> {
  const controller = controllerRef;
  if (!controller) {
    return { ok: false, reason: 'error', message: '앱이 아직 준비되지 않았어요.' };
  }
  const state = controller.store.getState();
  if (!state.profile?.seatId) {
    return { ok: false, reason: 'error', message: '먼저 자리를 골라 주세요.' };
  }
  if (joining) {
    return { ok: false, reason: 'error', message: '방에 들어가는 중이에요. 잠시만요.' };
  }
  joining = true;
  try {
    const now = Date.now();
    const draft = buildMyPresence(state, now, { hidden: document.hidden, idleMs: now - lastActivity });
    if (!draft) return { ok: false, reason: 'error', message: '먼저 자리를 골라 주세요.' };
    const session: ActiveSession = {
      token: ++sessionSeq,
      code: normalizeRoomCode(code),
      uid: svc.uid,
      seatId: draft.seatId,
      offline: false,
      events: undefined as unknown as RoomEvents,
    };
    session.events = createEvents(session);
    const result = await svc.joinRoom(code, draft, session.events);
    if (!result.ok) {
      if (sessionSeq === session.token) sessionSeq += 1;
      return result;
    }
    activeSession = session;
    session.seatId = result.seatId;
    lastReactionAt = 0;
    pendingForce = false;
    // joinRoom이 이미 내 presence(좌석 포함)를 썼으므로 같은 내용을 한 번 더 쓰지 않는다.
    lastSignature = presenceChangeSignature({ ...draft, seatId: result.seatId });
    lastPresenceWriteAt = Date.now();
    if (state.profile.seatId !== result.seatId) controller.chooseSeat(result.seatId);
    const roomState: RoomUiState = {
      code: result.code,
      meta: result.meta,
      myUid: svc.uid,
      peers: [],
      reactions: [],
      connection: navigator.onLine === false ? 'offline' : 'online',
      seatId: result.seatId,
    };
    controller.store.setState({ room: roomState });
    try {
      sessionStorage.setItem(ROOM_SESSION_KEY, result.code);
    } catch {
      // 저장 불가해도 방은 유지
    }
    pendingJoinCode = null;
    if (!opts.silent) {
      if (result.fallbackSeat) {
        controller.showToast(`그 자리는 이미 사용 중이라 ${seatLabel(result.seatId)} 자리로 앉았어요.`);
        controller.announce(`${seatLabel(result.seatId)} 자리로 앉아 방에 들어왔어요.`);
      } else {
        controller.showToast('방에 들어왔어요. 조용히 함께 공부해요.');
        controller.announce('방에 들어왔어요. 조용히 함께 공부해요.');
      }
    }
    return result;
  } catch (error) {
    return { ok: false, reason: 'error', message: errorText(error) };
  } finally {
    joining = false;
  }
}

async function rejoinSession(session: ActiveSession): Promise<void> {
  if (activeSession !== session) return;
  const controller = controllerRef;
  const svc = service;
  if (!controller || !svc) return;
  const code = session.code;
  activeSession = null;
  const result = await joinInternal(svc, code, { silent: true });
  if (result.ok) {
    controller.showToast('다시 연결됐어요. 방으로 돌아왔어요.');
    controller.announce('다시 연결돼서 방으로 돌아왔어요.');
  } else {
    clearSessionLocal('방에 다시 들어가지 못해 혼자 모드로 계속해요.');
    try {
      await svc.leaveRoom();
    } catch {
      // ignore
    }
  }
}

function handleStoreChange(state: AppState, prev: AppState): void {
  const controller = controllerRef;
  if (!controller) return;
  // 데이터 초기화 등으로 프로필이 사라지면 방에서도 나간다
  if (!state.profile && prev.profile) {
    if (activeSession) {
      const svc = service;
      clearSessionLocal(undefined, false);
      try {
        sessionStorage.removeItem(ROOM_SESSION_KEY);
      } catch {
        // ignore
      }
      void svc?.leaveRoom();
    }
    pendingJoinCode = null;
    autoJoinTried = false;
    return;
  }
  // 프로필이 생기고 입장 대기 중인 코드가 있으면 자동 입장 (?room=CODE 또는 새로고침 복원)
  if (!state.room && state.profile && pendingJoinCode && !joining && !autoJoinTried) {
    void attemptAutoJoin();
    return;
  }
  if (state.room && activeSession) {
    if (state.active !== prev.active) {
      // 시작·일시정지·재개·휴식·완료는 남은 시간이 같아도 상대 화면이 멈춰야 하므로 바로 보낸다.
      schedulePublish(180, true);
    } else if (state.profile !== prev.profile || state.sessions !== prev.sessions) {
      schedulePublish(250);
    }
  }
}

async function attemptAutoJoin(): Promise<void> {
  const controller = controllerRef;
  const code = pendingJoinCode;
  pendingJoinCode = null;
  autoJoinTried = true;
  if (!controller || !code) return;
  const result = await roomManager.joinRoom(code);
  if (!result.ok) {
    controller.showToast(`방에 들어가지 못했어요. ${result.message}`);
    controller.announce(`방에 들어가지 못했어요. ${result.message}`);
  }
}

export const roomManager = {
  init(controller: AppController): void {
    controllerRef = controller;
    try {
      const urlCode = new URLSearchParams(window.location.search).get('room');
      if (urlCode) {
        const normalized = normalizeRoomCode(urlCode);
        if (isValidRoomCode(normalized)) pendingJoinCode = normalized;
      }
      if (!pendingJoinCode) {
        const saved = sessionStorage.getItem(ROOM_SESSION_KEY);
        if (saved) {
          const normalized = normalizeRoomCode(saved);
          if (isValidRoomCode(normalized)) pendingJoinCode = normalized;
        }
      }
    } catch {
      // ignore
    }
    if (!isRealtimeConfigured()) return;
    controller.store.subscribe((state, prev) => handleStoreChange(state, prev));
    if (!lifecycleAttached) {
      lifecycleAttached = true;
      window.addEventListener(
        'pointerdown',
        () => {
          markActivity();
          schedulePublish(500);
        },
        { passive: true, capture: true },
      );
      window.addEventListener(
        'keydown',
        () => {
          markActivity();
          schedulePublish(500);
        },
        true,
      );
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') markActivity();
        schedulePublish(120);
      });
    }
    presenceTimer = setInterval(() => emitPresence(false), PRESENCE_CHECK_MS);
    // 학생 모드에서는 서버 전체 방 목록을 읽는 만료 정리를 하지 않는다.
    if (controller.store.getState().access.mode !== 'guest') {
      cleanupTimer = setInterval(() => {
        void roomManager.cleanupExpired();
      }, CLEANUP_INTERVAL_MS);
      window.setTimeout(() => {
        void roomManager.cleanupExpired();
      }, 4000);
    }
    if (controller.store.getState().profile && pendingJoinCode) void attemptAutoJoin();
  },

  isAvailable(): boolean {
    return isRealtimeConfigured();
  },

  async cleanupExpired(): Promise<void> {
    if (!isRealtimeConfigured()) return;
    try {
      const svc = await ensureService();
      await svc.cleanupExpired();
    } catch {
      // 오프라인 등은 다음 주기에 다시
    }
  },

  async createRoom(name: string): Promise<CreateResult> {
    const controller = controllerRef;
    if (!controller) return { ok: false, message: '앱이 아직 준비되지 않았어요.' };
    if (!isRealtimeConfigured()) return { ok: false, message: '지금은 방 기능을 쓸 수 없어요.' };
    const checked = validateRoomName(name);
    if (!checked.ok) return { ok: false, message: checked.reason };
    if (!controller.store.getState().profile?.seatId) return { ok: false, message: '먼저 자리를 골라 주세요.' };
    if (controller.store.getState().room) return { ok: false, message: '이미 방에 들어가 있어요.' };
    try {
      const svc = await ensureService();
      const draft = buildMyPresence(controller.store.getState(), Date.now(), {
        hidden: document.hidden,
        idleMs: Date.now() - lastActivity,
      });
      if (!draft) return { ok: false, message: '먼저 자리를 골라 주세요.' };
      const created = await svc.createRoom(checked.value, draft);
      if (!created.ok) return created;
      const joined = await joinInternal(svc, created.code);
      if (!joined.ok) return { ok: false, message: joined.message };
      return { ok: true, code: created.code };
    } catch (error) {
      return { ok: false, message: errorText(error) };
    }
  },

  async joinRoom(code: string): Promise<JoinResult> {
    const controller = controllerRef;
    if (!controller) return { ok: false, reason: 'error', message: '앱이 아직 준비되지 않았어요.' };
    if (!isRealtimeConfigured()) {
      return { ok: false, reason: 'error', message: '지금은 방 기능을 쓸 수 없어요. Firebase 설정이 필요해요.' };
    }
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) {
      return { ok: false, reason: 'not-found', message: '6자리 방 코드를 확인해 주세요.' };
    }
    if (controller.store.getState().room) {
      return { ok: false, reason: 'error', message: '이미 방에 들어가 있어요. 먼저 방에서 나와 주세요.' };
    }
    try {
      const svc = await ensureService();
      return await joinInternal(svc, normalized);
    } catch (error) {
      return { ok: false, reason: 'error', message: errorText(error) };
    }
  },

  async leaveRoom(silent = false): Promise<void> {
    const wasInRoom = Boolean(activeSession);
    clearSessionLocal();
    try {
      await service?.leaveRoom();
    } catch {
      // ignore
    }
    if (wasInRoom && !silent && controllerRef) {
      controllerRef.showToast('방에서 나왔어요. 이제 혼자 모드로 공부해요.');
    }
  },

  async setLocked(locked: boolean): Promise<void> {
    const svc = service;
    if (!svc || !controllerRef?.store.getState().room) return;
    try {
      await svc.setLocked(locked);
    } catch {
      controllerRef.showToast('잠금은 방을 만든 사람만 바꿀 수 있어요.');
    }
  },

  async closeRoom(): Promise<void> {
    const svc = service;
    if (!svc) return;
    try {
      await svc.closeRoom();
    } catch {
      controllerRef?.showToast('방을 닫지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    clearSessionLocal('방을 닫았어요. 모두 혼자 모드로 이어서 공부해요.');
  },

  async sendReaction(kind: ReactionKind): Promise<boolean> {
    const controller = controllerRef;
    const svc = service;
    const room = controller?.store.getState().room;
    if (!controller || !svc || !room || room.connection !== 'online') return false;
    const now = Date.now();
    if (now - lastReactionAt < ROOM_REACTION_COOLDOWN_MS) {
      const wait = Math.ceil((ROOM_REACTION_COOLDOWN_MS - (now - lastReactionAt)) / 1000);
      controller.showToast(`반응은 10초에 한 번 보낼 수 있어요. ${wait}초 뒤에 다시 보내요.`);
      return false;
    }
    lastReactionAt = now;
    try {
      await svc.sendReaction(kind);
      return true;
    } catch {
      lastReactionAt = 0;
      controller.showToast('반응을 보내지 못했어요. 연결을 확인해 주세요.');
      return false;
    }
  },

  reactionCooldownRemaining(): number {
    return Math.max(0, ROOM_REACTION_COOLDOWN_MS - (Date.now() - lastReactionAt));
  },

  /** 테스트·정리용 */
  dispose(): void {
    clearSessionLocal();
    if (presenceTimer !== null) clearInterval(presenceTimer);
    if (cleanupTimer !== null) clearInterval(cleanupTimer);
    presenceTimer = null;
    cleanupTimer = null;
    service?.dispose();
    service = null;
    servicePromise = null;
    activeSession = null;
  },
};
