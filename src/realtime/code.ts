/** 혼동 문자(O, 0, I, 1)를 뺀 32문자 — 32^6 ≈ 10.7억 가지 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let code = '';
  for (const byte of bytes) {
    code += ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length] ?? 'A';
  }
  return code;
}

/** 입력에서 허용 문자만 남기고 대문자로 바꿔 최대 6자리로 자른다. */
export function normalizeRoomCode(raw: string): string {
  let out = '';
  for (const ch of raw.toUpperCase()) {
    if (ROOM_CODE_ALPHABET.includes(ch) && out.length < ROOM_CODE_LENGTH) out += ch;
  }
  return out;
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_RE.test(code);
}

/** 방 코드를 RTDB 키로 쓸 SHA-256 16진수 해시로 바꾼다. (코드 원문은 DB 키에 남지 않음) */
export async function hashRoomCode(code: string): Promise<string> {
  const data = new TextEncoder().encode(`mogaksil-room:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const ROOM_NAME_MAX = 30;

export function normalizeRoomName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, ROOM_NAME_MAX).join('');
}

export type RoomNameResult = { ok: true; value: string } | { ok: false; reason: string };

export function validateRoomName(raw: string): RoomNameResult {
  const value = normalizeRoomName(raw);
  const length = Array.from(value).length;
  if (length < 2 || length > ROOM_NAME_MAX) {
    return { ok: false, reason: `방 이름은 2~${ROOM_NAME_MAX}자로 입력해 주세요.` };
  }
  if (!/[\p{L}\p{N}]/u.test(value)) {
    return { ok: false, reason: '방 이름에 글자나 숫자를 넣어 주세요.' };
  }
  if (/(.)\1{5,}/u.test(value)) {
    return { ok: false, reason: '같은 글자를 너무 많이 반복할 수 없어요.' };
  }
  return { ok: true, value };
}
