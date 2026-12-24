export type RoomStatus = 'focusing' | 'break' | 'away';
export type ReactionKind = 'focus' | 'break' | 'cheer';
export type RoomConnection = 'online' | 'offline';

/** 내가 방에 보내는 presence 내용 */
export type PresenceDraft = {
  nickname: string;
  avatarColor: string;
  lampColor: string;
  accessory: number;
  seatId: string;
  status: RoomStatus;
  paused: boolean;
  remainingSec: number;
  todayFocusMin: number;
};

export type PresenceRecord = PresenceDraft & { uid: string; updatedAt: number };
export type RoomPeer = PresenceRecord & { receivedAt: number };

export type RoomMeta = {
  name: string;
  hostUid: string;
  locked: boolean;
  createdAt: number;
  lastSeenAt: number;
};

export type RoomReaction = {
  id: string;
  uid: string;
  kind: ReactionKind;
  createdAt: number;
};

/** 앱 상태에 담기는 현재 방 스냅숏 (내 presence는 제외) */
export type RoomUiState = {
  code: string;
  meta: RoomMeta;
  myUid: string;
  peers: RoomPeer[];
  reactions: RoomReaction[];
  connection: RoomConnection;
  seatId: string;
};

export type RoomEvents = {
  onMeta(meta: RoomMeta | null): void;
  onPeers(peers: RoomPeer[]): void;
  onReactions(reactions: RoomReaction[]): void;
  onConnection(online: boolean): void;
};

export type JoinFailureReason = 'not-found' | 'locked' | 'full' | 'seat-taken' | 'offline' | 'error';

export type JoinResult =
  | { ok: true; code: string; seatId: string; fallbackSeat: boolean; meta: RoomMeta }
  | { ok: false; reason: JoinFailureReason; message: string };

export type CreateResult = { ok: true; code: string } | { ok: false; message: string };

export type RoomService = {
  readonly uid: string;
  createRoom(name: string, me: PresenceDraft): Promise<CreateResult>;
  joinRoom(code: string, me: PresenceDraft, events: RoomEvents): Promise<JoinResult>;
  leaveRoom(options?: { remote?: boolean }): Promise<void>;
  updatePresence(me: PresenceDraft): Promise<void>;
  sendReaction(kind: ReactionKind): Promise<void>;
  setLocked(locked: boolean): Promise<void>;
  closeRoom(): Promise<void>;
  cleanupExpired(): Promise<void>;
  dispose(): void;
};

export const MAX_ROOM_MEMBERS = 24;
export const ROOM_REACTION_COOLDOWN_MS = 10_000;
export const ROOM_REACTION_TTL_MS = 30_000;
export const ROOM_IDLE_TTL_MS = 10 * 60_000;
export const ROOM_MAX_AGE_MS = 24 * 60 * 60_000;

export const REACTION_LABELS: Record<ReactionKind, string> = {
  focus: '집중 시작',
  break: '휴식',
  cheer: '응원',
};
