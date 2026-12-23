import { recomputeGarden } from '../domain/garden';
import type { ActiveTimer, Goal, Profile, Session, TimerSettings } from '../domain/types';
import {
  sanitizeActive,
  sanitizeGoal,
  sanitizeProfile,
  sanitizeSessions,
  sanitizeSettings,
  saveActive,
  saveGoal,
  saveGarden,
  saveProfile,
  saveSessions,
  saveSettings,
  STORAGE_KEYS,
  type KeyValueStore,
} from './storage';

export const BACKUP_APP = 'mogaksil' as const;
export const BACKUP_VERSION = 1 as const;
export const RECORD_CODE_GZIP = 'MGK1:';
export const RECORD_CODE_PLAIN = 'MGK1P:';

export type BackupData = {
  app: 'mogaksil';
  version: 1;
  exportedAt: number;
  profile: Profile | null;
  settings: TimerSettings;
  sessions: Session[];
  active: ActiveTimer | null;
  goal: Goal | null;
};

export type BackupSource = {
  profile: Profile | null;
  settings: TimerSettings;
  sessions: readonly Session[];
  active: ActiveTimer | null;
  goal: Goal | null;
};

export function buildBackup(source: BackupSource, now: number): BackupData {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now,
    profile: source.profile,
    settings: sanitizeSettings(source.settings),
    sessions: sanitizeSessions(source.sessions),
    active: sanitizeActive(source.active),
    goal: sanitizeGoal(source.goal),
  };
}

/** 외부에서 들어온 백업을 검증한다. 형식이 다르면 null */
export function sanitizeBackup(raw: unknown): BackupData | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.app !== BACKUP_APP || r.version !== BACKUP_VERSION) return null;
  if (!Array.isArray(r.sessions)) return null;
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: typeof r.exportedAt === 'number' && Number.isFinite(r.exportedAt) ? r.exportedAt : 0,
    profile: r.profile === null || r.profile === undefined ? null : sanitizeProfile(r.profile),
    settings: sanitizeSettings(r.settings),
    sessions: sanitizeSessions(r.sessions),
    active: sanitizeActive(r.active),
    goal: sanitizeGoal(r.goal),
  };
}

/** 백업을 현재 저장소에 덮어쓰고, 세션 기준으로 화분을 다시 계산한다. */
export function writeBackupToStorage(kv: KeyValueStore, data: BackupData): void {
  if (data.profile) saveProfile(kv, data.profile);
  else kv.remove(STORAGE_KEYS.profile);
  saveSettings(kv, sanitizeSettings(data.settings));
  saveSessions(kv, data.sessions);
  saveActive(kv, data.active);
  saveGoal(kv, data.goal);
  saveGarden(kv, recomputeGarden(data.sessions));
}

/** 파일 가져오기: JSON 텍스트 또는 기록 코드를 모두 받는다 */
export async function parseBackupText(text: string): Promise<BackupData | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('MGK1')) return decodeBackupCode(trimmed);
  try {
    return sanitizeBackup(JSON.parse(trimmed));
  } catch {
    return null;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

type ByteStream = {
  writable: WritableStream<Uint8Array | BufferSource>;
  readable: ReadableStream<Uint8Array | BufferSource>;
};

async function pipeBytes(bytes: Uint8Array, stream: ByteStream): Promise<Uint8Array> {
  const writer = stream.writable.getWriter() as WritableStreamDefaultWriter<Uint8Array>;
  // 손상된 데이터에서는 write/close가 거부될 수 있으므로 반드시 처리한다.
  const writing = writer.write(bytes).catch(() => undefined);
  const closing = writer.close().catch(() => undefined);
  try {
    const buffer = await new Response(stream.readable as ReadableStream).arrayBuffer();
    await writing;
    await closing;
    return new Uint8Array(buffer);
  } catch (error) {
    await writing;
    await closing;
    throw error;
  }
}

/**
 * 기록 코드로 내보낸다. 가능하면 gzip(MGK1:), 압축 스트림이 없으면 평문(MGK1P:)으로 만든다.
 * 형식이 바뀌지 않도록 접두사를 붙인다.
 */
export async function encodeBackupCode(data: BackupData): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(data));
  const gzipCtor = (globalThis as { CompressionStream?: new (format: string) => CompressionStream })
    .CompressionStream;
  if (typeof gzipCtor === 'function') {
    try {
      const gz = await pipeBytes(json, new gzipCtor('gzip'));
      return RECORD_CODE_GZIP + bytesToBase64Url(gz);
    } catch {
      // 아래 평문 형식으로 폴백
    }
  }
  return RECORD_CODE_PLAIN + bytesToBase64Url(json);
}

/** 기록 코드를 해독·검증한다. 손상됐거나 형식이 다르면 null */
export async function decodeBackupCode(raw: string): Promise<BackupData | null> {
  const code = raw.replace(/\s+/g, '');
  try {
    if (code.startsWith(RECORD_CODE_GZIP)) {
      const gunzipCtor = (
        globalThis as { DecompressionStream?: new (format: string) => DecompressionStream }
      ).DecompressionStream;
      if (typeof gunzipCtor !== 'function') return null;
      const gz = base64UrlToBytes(code.slice(RECORD_CODE_GZIP.length));
      const json = await pipeBytes(gz, new gunzipCtor('gzip'));
      return sanitizeBackup(JSON.parse(new TextDecoder().decode(json)));
    }
    if (code.startsWith(RECORD_CODE_PLAIN)) {
      const json = base64UrlToBytes(code.slice(RECORD_CODE_PLAIN.length));
      return sanitizeBackup(JSON.parse(new TextDecoder().decode(json)));
    }
    if (code.startsWith('{')) return sanitizeBackup(JSON.parse(code));
  } catch {
    return null;
  }
  return null;
}

/** 백업 파일 이름: mogaksil-backup-YYYYMMDD.json */
export function backupFileName(now: number): string {
  const d = new Date(now);
  return `mogaksil-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}.json`;
}
