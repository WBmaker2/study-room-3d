import { MAX_SESSIONS } from '../domain/sessions';
import { isValidSeatId } from '../domain/seats';
import { validateNickname } from '../domain/nickname';
import { localDate } from '../domain/timer';
import type {
  AccessoryId,
  ActiveTimer,
  FontScale,
  Garden,
  Goal,
  Profile,
  RoomTheme,
  Session,
  SoundId,
  ThemeMode,
  TimerSettings,
  ViewMode,
} from '../domain/types';
import { DEFAULT_SETTINGS } from '../domain/types';

export const STORAGE_PREFIX = 'mogaksil:v1:';
export const STORAGE_KEYS = {
  profile: `${STORAGE_PREFIX}profile`,
  settings: `${STORAGE_PREFIX}settings`,
  sessions: `${STORAGE_PREFIX}sessions`,
  active: `${STORAGE_PREFIX}active`,
  garden: `${STORAGE_PREFIX}garden`,
  goal: `${STORAGE_PREFIX}goal`,
} as const;

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type KeyValueStore = {
  readonly persistent: boolean;
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  remove(key: string): void;
};

/**
 * localStorage 우선, 쓸 수 없거나 쓰기에 실패하면 메모리 저장으로 폴백한다.
 * 백엔드 배열은 테스트에서 가짜 저장소를 주입하기 위해 받는다.
 */
export function createKeyValueStore(backends: StorageLike[]): KeyValueStore {
  const memory = new Map<string, string>();
  let backend: StorageLike | null = null;

  for (const candidate of backends) {
    try {
      const probeKey = `${STORAGE_PREFIX}__probe__`;
      candidate.setItem(probeKey, '1');
      candidate.removeItem(probeKey);
      backend = candidate;
      break;
    } catch {
      // 다음 백엔드 시도
    }
  }

  let fallback = backend === null;

  const readMemory = (key: string): string | null => (memory.has(key) ? (memory.get(key) ?? null) : null);

  return {
    get persistent() {
      return !fallback;
    },
    get(key) {
      if (memory.has(key)) return readMemory(key);
      if (!backend) return null;
      try {
        return backend.getItem(key);
      } catch {
        fallback = true;
        return readMemory(key);
      }
    },
    set(key, value) {
      if (fallback || !backend) {
        memory.set(key, value);
        return false;
      }
      try {
        memory.delete(key);
        backend.setItem(key, value);
        return true;
      } catch {
        fallback = true;
        memory.set(key, value);
        return false;
      }
    },
    remove(key) {
      memory.delete(key);
      if (!backend) return;
      try {
        backend.removeItem(key);
      } catch {
        fallback = true;
      }
    },
  };
}

export function parseJson(raw: string | null): unknown {
  if (raw == null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return false;
  return localDate(new Date(y, m - 1, d, 12).getTime()) === value;
}

export function sanitizeProfile(raw: unknown): Profile | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.nickname !== 'string') return null;
  const nickname = validateNickname(r.nickname);
  if (!nickname.ok) return null;
  if (!isHexColor(r.avatarColor) || !isHexColor(r.lampColor)) return null;
  const seatId = r.seatId === null || r.seatId === undefined ? null : isValidSeatId(r.seatId) ? r.seatId : undefined;
  if (seatId === undefined) return null;
  const viewMode: ViewMode = r.viewMode === '2d' ? '2d' : '3d';
  const accessory = (r.accessory === 1 || r.accessory === 2 ? r.accessory : 0) as AccessoryId;
  return {
    nickname: nickname.value,
    avatarColor: r.avatarColor.toLowerCase(),
    lampColor: r.lampColor.toLowerCase(),
    accessory,
    seatId,
    viewMode,
  };
}

const SOUND_IDS: readonly SoundId[] = ['none', 'rain', 'library', 'fire', 'cafe', 'white', 'waves'];
const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const FONT_SCALES: readonly FontScale[] = ['normal', 'large'];
const ROOM_THEMES: readonly RoomTheme[] = ['classic', 'library', 'sunset'];

export function sanitizeSettings(raw: unknown): TimerSettings {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_SETTINGS };
  const r = raw as Record<string, unknown>;
  return {
    focusMin: isFiniteNumber(r.focusMin)
      ? Math.round(clamp(r.focusMin, 5, 90))
      : DEFAULT_SETTINGS.focusMin,
    breakMin: isFiniteNumber(r.breakMin) ? Math.round(clamp(r.breakMin, 1, 30)) : DEFAULT_SETTINGS.breakMin,
    longBreakMin: isFiniteNumber(r.longBreakMin)
      ? Math.round(clamp(r.longBreakMin, 1, 30))
      : DEFAULT_SETTINGS.longBreakMin,
    soundId: SOUND_IDS.includes(r.soundId as SoundId) ? (r.soundId as SoundId) : DEFAULT_SETTINGS.soundId,
    volume: isFiniteNumber(r.volume) ? clamp(r.volume, 0, 1) : DEFAULT_SETTINGS.volume,
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    weeklyGoalBlocks: isFiniteNumber(r.weeklyGoalBlocks)
      ? Math.round(clamp(r.weeklyGoalBlocks, 1, 50))
      : DEFAULT_SETTINGS.weeklyGoalBlocks,
    theme: THEME_MODES.includes(r.theme as ThemeMode) ? (r.theme as ThemeMode) : DEFAULT_SETTINGS.theme,
    highContrast:
      typeof r.highContrast === 'boolean' ? r.highContrast : DEFAULT_SETTINGS.highContrast,
    fontScale: FONT_SCALES.includes(r.fontScale as FontScale)
      ? (r.fontScale as FontScale)
      : DEFAULT_SETTINGS.fontScale,
    roomTheme: ROOM_THEMES.includes(r.roomTheme as RoomTheme)
      ? (r.roomTheme as RoomTheme)
      : DEFAULT_SETTINGS.roomTheme,
    notifications:
      typeof r.notifications === 'boolean' ? r.notifications : DEFAULT_SETTINGS.notifications,
    keepAwake: typeof r.keepAwake === 'boolean' ? r.keepAwake : DEFAULT_SETTINGS.keepAwake,
  };
}

export function sanitizeSession(raw: unknown): Session | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id.length === 0) return null;
  if (!isValidDateString(r.date)) return null;
  if (!isFiniteNumber(r.startedAt) || !isFiniteNumber(r.endedAt)) return null;
  if (!isFiniteNumber(r.plannedMin) || !isFiniteNumber(r.focusMin)) return null;
  if (typeof r.completed !== 'boolean') return null;
  if (r.mode !== 'focus') return null;
  if (r.endedAt < r.startedAt) return null;
  if (r.focusMin < 0 || r.plannedMin <= 0) return null;
  return {
    id: r.id,
    date: r.date,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    plannedMin: Math.round(r.plannedMin),
    focusMin: Math.floor(r.focusMin),
    completed: r.completed,
    mode: 'focus',
  };
}

export function sanitizeSessions(raw: unknown): Session[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, Session>();
  for (const item of raw) {
    const session = sanitizeSession(item);
    if (session && !byId.has(session.id)) byId.set(session.id, session);
  }
  const sorted = [...byId.values()].sort(
    (a, b) => a.endedAt - b.endedAt || a.startedAt - b.startedAt,
  );
  return sorted.length > MAX_SESSIONS ? sorted.slice(sorted.length - MAX_SESSIONS) : sorted;
}

const ACTIVE_STATES = ['focusing', 'paused', 'break', 'breakPaused'] as const;

export function sanitizeActive(raw: unknown): ActiveTimer | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!ACTIVE_STATES.includes(r.state as ActiveTimer['state'])) return null;
  if (!isFiniteNumber(r.startedAt) || !isFiniteNumber(r.firstStartedAt)) return null;
  if (!isFiniteNumber(r.accumulatedMs) || r.accumulatedMs < 0) return null;
  if (!isFiniteNumber(r.plannedMin) || r.plannedMin <= 0 || r.plannedMin > 180) return null;
  const state = r.state as ActiveTimer['state'];
  const running = state === 'focusing' || state === 'break';
  if (running) {
    if (!isFiniteNumber(r.endsAt)) return null;
    return {
      state,
      startedAt: r.startedAt,
      firstStartedAt: r.firstStartedAt,
      endsAt: r.endsAt,
      remainingMs: null,
      accumulatedMs: r.accumulatedMs,
      plannedMin: Math.round(r.plannedMin),
    };
  }
  if (!isFiniteNumber(r.remainingMs)) return null;
  return {
    state,
    startedAt: r.startedAt,
    firstStartedAt: r.firstStartedAt,
    endsAt: null,
    remainingMs: Math.max(0, r.remainingMs),
    accumulatedMs: r.accumulatedMs,
    plannedMin: Math.round(r.plannedMin),
  };
}

export function sanitizeGarden(raw: unknown): Garden {
  if (typeof raw !== 'object' || raw === null) return { totalFocusMin: 0, blocksCompleted: 0 };
  const r = raw as Record<string, unknown>;
  const total = isFiniteNumber(r.totalFocusMin) ? Math.max(0, Math.floor(r.totalFocusMin)) : 0;
  const blocks = isFiniteNumber(r.blocksCompleted) ? Math.max(0, Math.floor(r.blocksCompleted)) : 0;
  return { totalFocusMin: total, blocksCompleted: blocks };
}

export const GOAL_MAX_LENGTH = 40;

/** 오늘의 목표: 제어문자 제거·앞뒤 공백 제거 후 1~40자 */
export function normalizeGoalText(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, GOAL_MAX_LENGTH).join('');
}

export function sanitizeGoal(raw: unknown): Goal | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isValidDateString(r.date) || typeof r.text !== 'string') return null;
  const text = normalizeGoalText(r.text);
  if (text.length === 0) return null;
  return { date: r.date, text };
}

export function loadProfile(kv: KeyValueStore): Profile | null {
  const raw = kv.get(STORAGE_KEYS.profile);
  const parsed = parseJson(raw);
  const profile = sanitizeProfile(parsed);
  if (raw != null && profile === null) kv.remove(STORAGE_KEYS.profile);
  return profile;
}

export function saveProfile(kv: KeyValueStore, profile: Profile): void {
  kv.set(STORAGE_KEYS.profile, JSON.stringify(profile));
}

export function loadSettings(kv: KeyValueStore): TimerSettings {
  return sanitizeSettings(parseJson(kv.get(STORAGE_KEYS.settings)));
}

export function saveSettings(kv: KeyValueStore, settings: TimerSettings): void {
  kv.set(STORAGE_KEYS.settings, JSON.stringify(settings));
}

export function loadSessions(kv: KeyValueStore): Session[] {
  return sanitizeSessions(parseJson(kv.get(STORAGE_KEYS.sessions)));
}

export function saveSessions(kv: KeyValueStore, sessions: readonly Session[]): void {
  kv.set(STORAGE_KEYS.sessions, JSON.stringify(sessions));
}

export function loadActive(kv: KeyValueStore): ActiveTimer | null {
  return sanitizeActive(parseJson(kv.get(STORAGE_KEYS.active)));
}

export function saveActive(kv: KeyValueStore, active: ActiveTimer | null): void {
  if (active === null) kv.remove(STORAGE_KEYS.active);
  else kv.set(STORAGE_KEYS.active, JSON.stringify(active));
}

export function loadGarden(kv: KeyValueStore): Garden {
  return sanitizeGarden(parseJson(kv.get(STORAGE_KEYS.garden)));
}

export function saveGarden(kv: KeyValueStore, garden: Garden): void {
  kv.set(STORAGE_KEYS.garden, JSON.stringify(garden));
}

export function loadGoal(kv: KeyValueStore): Goal | null {
  const raw = kv.get(STORAGE_KEYS.goal);
  const goal = sanitizeGoal(parseJson(raw));
  if (raw != null && goal === null) kv.remove(STORAGE_KEYS.goal);
  return goal;
}

export function saveGoal(kv: KeyValueStore, goal: Goal | null): void {
  if (goal === null) kv.remove(STORAGE_KEYS.goal);
  else kv.set(STORAGE_KEYS.goal, JSON.stringify(goal));
}

export function clearAllData(kv: KeyValueStore): void {
  for (const key of Object.values(STORAGE_KEYS)) kv.remove(key);
}
