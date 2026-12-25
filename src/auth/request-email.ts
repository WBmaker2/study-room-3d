/** 승인 대기 교사에게 보여 주는 질문 문구(요청 그대로). */
export const ACCESS_REQUEST_PROMPT = '관리자에게 사용 권한을 요청하겠습니까?';

/** 관리자에게 가는 승인 요청 이메일의 핵심 문구(요청 그대로). */
export const ACCESS_REQUEST_EMAIL_LINE =
  '교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.';

export const ACCESS_REQUEST_SUBJECT = `[모각실] ${ACCESS_REQUEST_EMAIL_LINE}`;

/**
 * FormSubmit AJAX 엔드포인트(`https://formsubmit.co/ajax/<별칭>`). 서버 키 없이 관리자에게 요청 메일을 보낸다.
 * 관리자 주소가 저장소에 남지 않도록 빌드 환경 변수로 받는다. 비어 있으면 메일 없이 대기 목록에만 남긴다.
 * 첫 요청 때 관리자 메일함으로 오는 확인(Activate Form) 링크를 한 번 누르면 이후 계속 발송된다.
 */
export const ACCESS_REQUEST_ENDPOINT: string = import.meta.env.VITE_ACCESS_REQUEST_ENDPOINT ?? '';

export type AccessRequestEmailPayload = {
  _subject: string;
  _template: 'table';
  _captcha: 'false';
  name: string;
  email: string;
  message: string;
};

/** 한국 표준시(KST, UTC+9) 고정 표기 — 실행 환경 시간대와 무관하게 같은 문구를 만든다. */
function formatKst(ms: number): string {
  const kst = new Date(ms + 9 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${kst.getUTCFullYear()}-${p(kst.getUTCMonth() + 1)}-${p(kst.getUTCDate())} ${p(
    kst.getUTCHours(),
  )}:${p(kst.getUTCMinutes())} (KST)`;
}

export function buildAccessRequestEmail(input: {
  email: string;
  displayName?: string;
  requestedAt: number;
  adminUrl: string;
}): { subject: string; payload: AccessRequestEmailPayload } {
  const displayName = (input.displayName ?? '').trim().slice(0, 40);
  const lines = [ACCESS_REQUEST_EMAIL_LINE, '', `요청 계정: ${input.email}`];
  if (displayName) lines.push(`요청자 이름: ${displayName}`);
  lines.push(
    `요청 시각: ${formatKst(input.requestedAt)}`,
    `관리자 페이지: ${input.adminUrl}`,
    '',
    '관리자 페이지에서 이 계정을 교사로 등록하면 모각실을 이용할 수 있어요.',
  );
  return {
    subject: ACCESS_REQUEST_SUBJECT,
    payload: {
      _subject: ACCESS_REQUEST_SUBJECT,
      _template: 'table',
      _captcha: 'false',
      name: displayName || '모각실 교사',
      email: input.email,
      message: lines.join('\n'),
    },
  };
}

/** FormSubmit 응답을 이메일 발송 성공 여부로 해석한다. */
export function isFormSubmitSuccess(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const success = (body as { success?: unknown }).success;
  return success === true || success === 'true';
}
