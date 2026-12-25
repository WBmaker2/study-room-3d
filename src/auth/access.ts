/**
 * 교사 Google 계정 허용 목록의 순수 규칙과 파서.
 * Firebase 보안 규칙(database.rules.json)의 이메일 키 규칙과 같은 방식으로 이메일을 정규화한다.
 */

import { sha256Hex } from './sha256';

/**
 * 관리자 이메일(소문자)의 SHA-256 값. 주소를 저장소에 남기지 않으려고 값만 두고 화면 구분에만 쓴다.
 * 실제 권한은 보안 규칙이 `/admins/{emailKey}` 값으로 확인한다. 에뮬레이터 시험에서만 환경 변수로 바꾼다.
 */
export const ADMIN_EMAIL_SHA256: string =
  (import.meta.env.VITE_FIREBASE_EMULATOR === '1' && import.meta.env.VITE_TEST_ADMIN_EMAIL_SHA256) ||
  '53e4537aafeaab61d48bc4b9ab1e9f3a4bd6c9f816d58005e8383845cd2b627d';

export type TeacherIdentity = {
  uid: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
};

export type TeacherEntry = {
  email: string;
  active: boolean;
  addedAt: number;
  addedBy: string;
};

export type AccessRequestEntry = {
  email: string;
  uid: string;
  displayName: string;
  requestedAt: number;
};

/** 이메일은 소문자·앞뒤 공백 제거로 통일한다. */
export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

/**
 * Realtime Database 키로 쓸 이메일. RTDB 키에 점(.)을 쓸 수 없어 쉼표로 바꾼다.
 * 보안 규칙에서도 `auth.token.email.toLowerCase().replace('.', ',')`로 같은 키를 만든다(모든 점을 바꿈).
 */
export function emailKey(email: string): string {
  return normalizeEmail(email).replace(/\./g, ',');
}

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** 관리자 페이지에서 입력한 교사 Google 이메일 검증. RTDB 키로 안전한 문자만 허용한다. */
export function isValidTeacherEmail(value: string): boolean {
  const email = normalizeEmail(value);
  if (email.length < 6 || email.length > 254) return false;
  if (!EMAIL_RE.test(email)) return false;
  for (const ch of [',', '$', '#', '[', ']', '/']) {
    if (email.includes(ch)) return false;
  }
  return true;
}

export function isAdminEmail(
  email: string | null | undefined,
  expectedHash: string = ADMIN_EMAIL_SHA256,
): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== '' && sha256Hex(normalized) === expectedHash;
}

export function buildTeacherIdentity(input: {
  uid: string;
  email: string | null | undefined;
  displayName?: string | null;
}): TeacherIdentity | null {
  const email = normalizeEmail(input.email);
  if (!email) return null;
  return {
    uid: input.uid,
    email,
    displayName: (input.displayName ?? '').trim().slice(0, 40),
    isAdmin: isAdminEmail(email),
  };
}

export function parseTeacherEntry(raw: unknown): TeacherEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.email !== 'string' || typeof r.active !== 'boolean' || typeof r.addedAt !== 'number') {
    return null;
  }
  return {
    email: normalizeEmail(r.email),
    active: r.active,
    addedAt: r.addedAt,
    addedBy: typeof r.addedBy === 'string' ? r.addedBy : '',
  };
}

/** `/teachers/{emailKey}` 값이 이 이메일의 활성 교사 등록인지 확인한다. */
export function isApprovedTeacherEntry(email: string, raw: unknown): boolean {
  const entry = parseTeacherEntry(raw);
  return Boolean(entry && entry.active && entry.email === normalizeEmail(email));
}

export function parseAccessRequestEntry(raw: unknown): AccessRequestEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.email !== 'string' || typeof r.uid !== 'string' || typeof r.requestedAt !== 'number') {
    return null;
  }
  return {
    email: normalizeEmail(r.email),
    uid: r.uid,
    displayName: typeof r.displayName === 'string' ? r.displayName.slice(0, 40) : '',
    requestedAt: r.requestedAt,
  };
}

/** 승인 요청 직후 대기 화면에 보여 줄 안내 문구. */
export function accessRequestResultMessage(emailSent: boolean): string {
  if (emailSent) {
    return '관리자에게 승인 요청을 보냈어요. 관리자가 승인하면 이 화면이 저절로 열려요.';
  }
  return '승인 요청을 접수했어요. 관리자 페이지의 승인 대기 목록에 표시되며, 관리자가 승인하면 이용할 수 있어요.';
}
