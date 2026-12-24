import { describe, expect, it } from 'vitest';
import {
  ADMIN_EMAIL,
  accessRequestResultMessage,
  buildTeacherIdentity,
  emailKey,
  isAdminEmail,
  isApprovedTeacherEntry,
  isValidTeacherEmail,
  normalizeEmail,
  parseAccessRequestEntry,
  parseTeacherEntry,
} from '../../src/auth/access';
import {
  ACCESS_REQUEST_EMAIL_LINE,
  ACCESS_REQUEST_ENDPOINT,
  ACCESS_REQUEST_PROMPT,
  ACCESS_REQUEST_SUBJECT,
  buildAccessRequestEmail,
  isFormSubmitSuccess,
} from '../../src/auth/request-email';

describe('access: 관리자·이메일 키', () => {
  it('관리자는 ketarou85@gmail.com이고 대소문자·공백을 정리해 비교한다', () => {
    expect(ADMIN_EMAIL).toBe('ketarou85@gmail.com');
    expect(isAdminEmail('ketarou85@gmail.com')).toBe(true);
    expect(isAdminEmail('  KETAROU85@Gmail.com ')).toBe(true);
    expect(isAdminEmail('ketarou85@gmail.com.evil')).toBe(false);
    expect(isAdminEmail('other@gmail.com')).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
  });

  it('이메일 키는 소문자로 바꾸고 점을 쉼표로 바꾼다', () => {
    expect(normalizeEmail('  Teacher.Kim@Gmail.COM ')).toBe('teacher.kim@gmail.com');
    expect(emailKey('Teacher.Kim@Gmail.COM')).toBe('teacher,kim@gmail,com');
    expect(emailKey('a.b.c@d.co.kr')).toBe('a,b,c@d,co,kr');
    // RTDB 키에 쓸 수 없는 문자(점 제외)가 남지 않는다
    expect(emailKey('teacher.kim@gmail.com')).not.toMatch(/[.$#/[\]/]/);
  });

  it('교사 이메일 검증: Google 계정 형태만 허용한다', () => {
    expect(isValidTeacherEmail('teacher@gmail.com')).toBe(true);
    expect(isValidTeacherEmail('  Teacher.Kim+class@School.kr ')).toBe(true);
    expect(isValidTeacherEmail('teacher')).toBe(false);
    expect(isValidTeacherEmail('teacher@')).toBe(false);
    expect(isValidTeacherEmail('teacher@gmail')).toBe(false);
    expect(isValidTeacherEmail('teacher @gmail.com')).toBe(false);
    expect(isValidTeacherEmail('a@gmail.com'.replace('a', 'a'.repeat(250)))).toBe(false);
    // RTDB 키 안전을 위해 쉼표·예약 문자는 거부
    for (const bad of ['te,acher@gmail.com', 'te$acher@gmail.com', 'te#acher@gmail.com', 'te[acher@gmail.com', 'te/acher@gmail.com']) {
      expect(isValidTeacherEmail(bad)).toBe(false);
    }
  });

  it('계정 정보를 TeacherIdentity로 만들고 관리자 여부를 표시한다', () => {
    expect(buildTeacherIdentity({ uid: 'u1', email: ' Teacher@Gmail.com ', displayName: ' 김선생 ' })).toEqual({
      uid: 'u1',
      email: 'teacher@gmail.com',
      displayName: '김선생',
      isAdmin: false,
    });
    expect(buildTeacherIdentity({ uid: 'u2', email: 'ketarou85@gmail.com', displayName: null })?.isAdmin).toBe(true);
    expect(buildTeacherIdentity({ uid: 'u3', email: null })).toBeNull();
  });
});

describe('access: 허용 목록·승인 요청 파서', () => {
  it('활성 등록이고 이메일이 같을 때만 승인한다', () => {
    const entry = { email: 'teacher@gmail.com', active: true, addedAt: 100, addedBy: ADMIN_EMAIL };
    expect(isApprovedTeacherEntry('Teacher@gmail.com', entry)).toBe(true);
    expect(isApprovedTeacherEntry('teacher@gmail.com', { ...entry, active: false })).toBe(false);
    expect(isApprovedTeacherEntry('other@gmail.com', entry)).toBe(false);
    expect(isApprovedTeacherEntry('teacher@gmail.com', { email: 'teacher@gmail.com', active: true })).toBe(false);
    expect(isApprovedTeacherEntry('teacher@gmail.com', null)).toBe(false);
  });

  it('교사 등록 값을 파싱한다', () => {
    expect(parseTeacherEntry({ email: 'Teacher@Gmail.com', active: true, addedAt: 123, addedBy: 'admin' })).toEqual({
      email: 'teacher@gmail.com',
      active: true,
      addedAt: 123,
      addedBy: 'admin',
    });
    expect(parseTeacherEntry('nope')).toBeNull();
    expect(parseAccessRequestEntry({ email: 't@gmail.com', uid: 'u1', requestedAt: 5 })).toEqual({
      email: 't@gmail.com',
      uid: 'u1',
      displayName: '',
      requestedAt: 5,
    });
    expect(parseAccessRequestEntry({ email: 't@gmail.com', uid: 'u1', requestedAt: 5, displayName: '김교사' })?.displayName).toBe('김교사');
    expect(parseAccessRequestEntry({ email: 't@gmail.com', uid: 'u1' })).toBeNull();
  });

  it('승인 요청 결과 문구는 이메일 발송 여부에 따라 다르다', () => {
    expect(accessRequestResultMessage(true)).toContain('관리자에게 승인 요청을 보냈어요');
    expect(accessRequestResultMessage(false)).toContain('승인 대기 목록');
  });
});

describe('request-email: 승인 요청 메일 내용', () => {
  const built = buildAccessRequestEmail({
    email: 'new.teacher@gmail.com',
    displayName: '새 선생님',
    requestedAt: Date.UTC(2026, 11, 24, 0, 30, 0),
    adminUrl: 'https://wbmaker2.github.io/study-room-3d/admin.html',
  });

  it('요청한 문구와 제목을 그대로 담는다', () => {
    expect(ACCESS_REQUEST_PROMPT).toBe('관리자에게 사용 권한을 요청하겠습니까?');
    expect(ACCESS_REQUEST_EMAIL_LINE).toBe('교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.');
    expect(ACCESS_REQUEST_SUBJECT).toContain(ACCESS_REQUEST_EMAIL_LINE);
    expect(built.subject).toBe(ACCESS_REQUEST_SUBJECT);
    expect(built.payload._subject).toBe(ACCESS_REQUEST_SUBJECT);
    expect(built.payload.message.startsWith(ACCESS_REQUEST_EMAIL_LINE)).toBe(true);
  });

  it('FormSubmit AJAX 형식과 요청자·관리자 페이지 정보를 담는다', () => {
    expect(ACCESS_REQUEST_ENDPOINT).toBe('https://formsubmit.co/ajax/ketarou85@gmail.com');
    expect(built.payload).toMatchObject({
      _template: 'table',
      _captcha: 'false',
      name: '새 선생님',
      email: 'new.teacher@gmail.com',
    });
    expect(built.payload.message).toContain('요청 계정: new.teacher@gmail.com');
    expect(built.payload.message).toContain('요청자 이름: 새 선생님');
    expect(built.payload.message).toContain('2026-12-24 09:30 (KST)');
    expect(built.payload.message).toContain('https://wbmaker2.github.io/study-room-3d/admin.html');
  });

  it('이름이 없으면 기본 이름을 쓰고 FormSubmit 응답을 해석한다', () => {
    const plain = buildAccessRequestEmail({
      email: 'a@gmail.com',
      requestedAt: 0,
      adminUrl: 'http://localhost/admin.html',
    });
    expect(plain.payload.name).toBe('모각실 교사');
    expect(plain.payload.message).not.toContain('요청자 이름:');
    expect(isFormSubmitSuccess({ success: 'true' })).toBe(true);
    expect(isFormSubmitSuccess({ success: true })).toBe(true);
    expect(isFormSubmitSuccess({ success: 'false' })).toBe(false);
    expect(isFormSubmitSuccess(null)).toBe(false);
    expect(isFormSubmitSuccess('ok')).toBe(false);
  });
});
