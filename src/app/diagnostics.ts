import type { AppState } from './store';

const DIAG_KEY = 'mogaksil:v1:diag';
const MAX_ENTRIES = 20;
let installed = false;

function readErrors(): string[] {
  try {
    const raw = sessionStorage.getItem(DIAG_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function record(message: string): void {
  const line = `${new Date().toISOString()} ${message}`.replace(/\s+/g, ' ').slice(0, 300);
  const list = readErrors();
  list.push(line);
  while (list.length > MAX_ENTRIES) list.shift();
  try {
    sessionStorage.setItem(DIAG_KEY, JSON.stringify(list));
  } catch {
    // 저장 불가 시 무시
  }
}

/** 개인정보 없이 최근 오류만 세션 저장소에 기억한다 (외부 전송 없음). */
export function installDiagnostics(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => {
    record(`error: ${event.message} @ ${event.filename}:${event.lineno}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    record(`unhandledrejection: ${reason.slice(0, 160)}`);
  });
}

/**
 * 문제 신고용 진단 문자열을 만든다. 닉네임·기록 내용·방 코드는 넣지 않는다.
 */
export function buildDiagnosticReport(state: AppState): string {
  const errors = readErrors();
  const lines = [
    '모각실 진단 정보',
    `시각: ${new Date().toISOString()}`,
    `화면: ${window.innerWidth}x${window.innerHeight} (dpr ${window.devicePixelRatio || 1})`,
    `언어: ${navigator.language}`,
    `보기: ${state.profile?.viewMode ?? 'none'} · 웹지엘: ${state.webglIssue ?? 'ok'}`,
    `테마: ${state.settings.theme} · 고대비: ${state.settings.highContrast} · 큰글자: ${state.settings.fontScale}`,
    `모션 줄이기: ${state.settings.reducedMotion} · 저장소: ${state.storagePersistent ? 'local' : 'memory'}`,
    `세션 수: ${state.sessions.length} · 활성 타이머: ${state.active?.state ?? 'none'}`,
    `서비스워커: ${'serviceWorker' in navigator && navigator.serviceWorker.controller ? 'controlled' : 'none'}`,
    `최근 오류(${errors.length}):`,
    ...(errors.length > 0 ? errors.map((e) => `- ${e}`) : ['- 없음']),
  ];
  return lines.join('\n');
}
