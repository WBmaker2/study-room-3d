import { PROFANITY_LIST } from '../data/profanity';

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 10;
export const MAX_SAME_CHAR_RUN = 3;

export type NicknameResult =
  | { ok: true; value: string }
  | { ok: false; value: string; reason: string };

/** 제어문자 제거 후 앞뒤 공백 제거 */
export function normalizeNickname(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim();
}

function hasLongRun(value: string): boolean {
  const chars = Array.from(value);
  let run = 1;
  for (let i = 1; i < chars.length; i += 1) {
    if (chars[i] === chars[i - 1]) {
      run += 1;
      if (run > MAX_SAME_CHAR_RUN) return true;
    } else {
      run = 1;
    }
  }
  return false;
}

export function validateNickname(raw: string): NicknameResult {
  const value = normalizeNickname(raw);
  const length = Array.from(value).length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) {
    return { ok: false, value, reason: `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 입력해 주세요.` };
  }
  if (!/[\p{L}\p{N}]/u.test(value)) {
    return { ok: false, value, reason: '글자나 숫자를 하나 이상 넣어 주세요.' };
  }
  if (hasLongRun(value)) {
    return { ok: false, value, reason: '같은 글자를 4번 넘게 이어 쓰지 말아 주세요.' };
  }
  const compact = value.toLowerCase().replace(/\s+/g, '');
  if (PROFANITY_LIST.some((word) => compact.includes(word))) {
    return { ok: false, value, reason: '사용할 수 없는 표현이 들어 있어요.' };
  }
  return { ok: true, value };
}
