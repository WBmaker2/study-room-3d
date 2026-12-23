export type ViewMode = '3d' | '2d';

export type AccessoryId = 0 | 1 | 2;

export type Profile = {
  nickname: string;
  avatarColor: string; // "#rrggbb"
  lampColor: string; // "#rrggbb"
  accessory: AccessoryId; // 0 없음, 1 머리 묶음, 2 헤드폰
  seatId: string | null; // "r0c0" ~ "r3c5"
  viewMode: ViewMode;
};

export type SoundId = 'none' | 'rain' | 'library' | 'fire' | 'cafe' | 'white' | 'waves';

export type ThemeMode = 'light' | 'dark' | 'system';
export type FontScale = 'normal' | 'large';
export type RoomTheme = 'classic' | 'library' | 'sunset';

export type TimerSettings = {
  focusMin: number; // 5~90, 기본 25
  breakMin: number; // 1~30, 기본 5
  longBreakMin: number; // 1~30, 기본 10
  soundId: SoundId;
  volume: number; // 0~1
  reducedMotion: boolean;
  weeklyGoalBlocks: number; // 1~50, 기본 10
  theme: ThemeMode; // 기본 system
  highContrast: boolean;
  fontScale: FontScale;
  roomTheme: RoomTheme;
  notifications: boolean;
  keepAwake: boolean;
};

export type Goal = {
  date: string; // YYYY-MM-DD (local)
  text: string; // 1~40자
};

export type Session = {
  id: string;
  date: string; // YYYY-MM-DD (local)
  startedAt: number; // epoch ms
  endedAt: number;
  plannedMin: number;
  focusMin: number; // 실제 집중 분(내림)
  completed: boolean;
  mode: 'focus';
};

export type ActiveState = 'focusing' | 'paused' | 'break' | 'breakPaused';

export type ActiveTimer = {
  state: ActiveState;
  startedAt: number; // 현재 구간 시작 시각
  firstStartedAt: number; // 세션 최초 시작 시각
  endsAt: number | null; // paused일 때 null
  remainingMs: number | null;
  accumulatedMs: number; // 이전 구간에서 이미 집중한 시간
  plannedMin: number;
};

export type Garden = {
  totalFocusMin: number;
  blocksCompleted: number;
};

export type PeerStatus = 'focusing' | 'break' | 'away';

export type Peer = {
  id: string;
  name: string;
  seatId: string;
  avatarColor: string;
  status: PeerStatus;
  remainingSec: number;
  isVirtual: boolean;
  isMe?: boolean;
};

export type UpdateItem = {
  text: string;
  children: string[];
};

export type UpdateEntry = {
  date: string; // YYYY-MM-DD
  items: UpdateItem[];
};

export const AVATAR_COLORS = [
  '#3b82f6',
  '#22c55e',
  '#f97316',
  '#ec4899',
  '#8b5cf6',
  '#14b8a6',
  '#eab308',
  '#ef4444',
] as const;

export const LAMP_COLORS = ['#fbbf24', '#f5e6c8', '#fb7185', '#6ee7b7'] as const;

export const ACCESSORY_LABELS = ['기본', '머리 묶음', '헤드폰'] as const;

export const THEME_LABELS: Record<ThemeMode, string> = {
  system: '기기 설정 따르기',
  light: '밝은 테마',
  dark: '저조도(다크) 테마',
};

export const ROOM_THEME_LABELS: Record<RoomTheme, string> = {
  classic: '기본 교실',
  library: '도서관',
  sunset: '노을 교실',
};

export const DEFAULT_SETTINGS: TimerSettings = {
  focusMin: 25,
  breakMin: 5,
  longBreakMin: 10,
  soundId: 'none',
  volume: 0.6,
  reducedMotion: false,
  weeklyGoalBlocks: 10,
  theme: 'system',
  highContrast: false,
  fontScale: 'normal',
  roomTheme: 'classic',
  notifications: false,
  keepAwake: false,
};
