import { get, ref } from 'firebase/database';
import { ensureRoomUser, getFirebaseRuntimeSync } from '../auth/firebase-runtime';
import { hashRoomCode } from './code';

export type GuestEntryResult =
  | { ok: true }
  | { ok: false; reason: 'not-found' | 'locked' | 'error' };

/**
 * 학생 방 링크(?room=CODE)로 들어온 사람이 실제로 참여할 수 있는 방인지 확인한다.
 * 존재하지 않거나 잠긴 방 링크로는 학생 모드(자습실 화면)에 들어갈 수 없다.
 */
export async function verifyGuestRoom(code: string): Promise<GuestEntryResult> {
  const runtime = getFirebaseRuntimeSync();
  if (!runtime) return { ok: false, reason: 'error' };
  try {
    const uid = await ensureRoomUser(runtime.auth);
    const hash = await hashRoomCode(code);
    const snap = await get(ref(runtime.db, `rooms/${hash}/meta`));
    const raw = snap.val() as Record<string, unknown> | null;
    if (!raw || typeof raw.name !== 'string' || typeof raw.hostUid !== 'string') {
      return { ok: false, reason: 'not-found' };
    }
    if (raw.locked === true && raw.hostUid !== uid) {
      return { ok: false, reason: 'locked' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
