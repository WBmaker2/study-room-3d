import {
  accessRequestResultMessage,
  ADMIN_EMAIL,
  type TeacherIdentity,
} from '../auth/access';
import { ACCESS_REQUEST_PROMPT } from '../auth/request-email';
import type { AccessSnapshot } from '../auth/access-service';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';

const GATE_NOTICE_KEY = 'mogaksil:gate-notice';

const GOOGLE_GLYPH = `<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z"/>
  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z"/>
  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.4-11.3-8l-6.6 5.1C9.5 39.6 16.2 44 24 44Z"/>
  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5Z"/>
</svg>`;

function takeGateNotice(): string {
  try {
    const raw = sessionStorage.getItem(GATE_NOTICE_KEY);
    if (raw) sessionStorage.removeItem(GATE_NOTICE_KEY);
    return raw ?? '';
  } catch {
    return '';
  }
}

function googleGlyph(): HTMLSpanElement {
  const span = h('span', { class: 'google-g' });
  span.innerHTML = GOOGLE_GLYPH;
  return span;
}

function adminPageHref(): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base}admin.html`;
}

function authErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (/network|offline|unavailable/i.test(code)) {
    return '네트워크에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요.';
  }
  return '잠시 문제가 생겼어요. 다시 시도해 주세요.';
}

/**
 * 승인된 교사만 자습실을 열 수 있는 Google 로그인 화면.
 * 승인되면 onApproved를 부르고, 승인된 뒤 권한이 풀리면 화면을 다시 불러와 안내한다.
 */
export function mountLoginGate(
  root: HTMLElement,
  handlers: {
    onApproved: (account: TeacherIdentity) => void;
  },
): void {
  document.documentElement.dataset.screen = 'gate';
  let snapshot: AccessSnapshot = { status: 'checking' };
  let notice = takeGateNotice();
  let busy = false;
  let autoPromptFor: string | null = null;
  let pendingResult: { emailSent: boolean } | null = null;
  let dialog: HTMLDialogElement | null = null;
  let approvedSeen = false;
  let reloading = false;
  let stopWatch: (() => void) | null = null;

  const body = h('div', { class: 'gate__body' });
  const foot = h(
    'div',
    { class: 'gate__foot' },
    h('span', {}, '학생은 선생님이 공유한 방 링크로 참여해요.'),
    h('a', { class: 'gate__link', href: adminPageHref() }, '관리자 페이지'),
  );
  const card = h(
    'section',
    { class: 'onboarding__card gate__card', 'aria-labelledby': 'gate-title' },
    h(
      'div',
      { class: 'onboarding__brand gate__brand' },
      h('div', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('sprout')),
      h('p', { class: 'eyebrow' }, '교사 전용 자습실'),
      h('h1', { id: 'gate-title' }, '모각실'),
      h(
        'p',
        { class: 'lede' },
        '관리자가 등록한 Google 계정의 교사만 모각실을 이용할 수 있어요.',
      ),
    ),
    body,
    foot,
  );
  root.replaceChildren(h('main', { class: 'gate', id: 'main-content' }, card));

  const loadService = () => import('../auth/access-service');

  const closeRequestDialog = () => {
    if (dialog) {
      const current = dialog;
      dialog = null;
      if (current.open) current.close();
    }
  };

  const switchAccount = async (message: string) => {
    notice = message;
    pendingResult = null;
    closeRequestDialog();
    try {
      const svc = await loadService();
      await svc.signOutCurrent();
    } catch {
      // 로그아웃 실패 시 새로고침으로 초기화
      window.location.reload();
    }
  };

  const startGoogleLogin = async () => {
    if (busy) return;
    busy = true;
    notice = '';
    render();
    try {
      const svc = await loadService();
      const result = await svc.beginGoogleLogin();
      busy = false;
      if (!result.ok) {
        notice = result.message;
        if (snapshot.status === 'signed-out') render();
        return;
      }
      if (!result.redirected && snapshot.status === 'signed-out') render();
    } catch (error) {
      busy = false;
      notice = authErrorMessage(error);
      if (snapshot.status === 'signed-out') render();
    }
  };

  const openRequestDialog = (account: TeacherIdentity) => {
    if (dialog?.open) return;
    const statusEl = h('p', { class: 'form-status', role: 'status', 'aria-live': 'polite' });
    const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '취소');
    const requestBtn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn-pulse' },
      iconLabel('check', '요청'),
    );
    const dlg = createDialog('modal--access-request');
    dlg.id = 'access-request-dialog';
    dlg.setAttribute('aria-labelledby', 'access-request-title');
    dlg.append(
      h(
        'div',
        { class: 'modal__header modal__header--center' },
        h('div', { class: 'modal__eyebrow' }, icon('lock'), h('span', {}, '사용 권한 승인 요청')),
        h('h2', { id: 'access-request-title' }, ACCESS_REQUEST_PROMPT),
        h(
          'p',
          { class: 'modal__subtitle' },
          `${account.email} 계정은 아직 등록되지 않았어요. 요청하면 ${ADMIN_EMAIL}로 승인 요청 이메일을 보내요.`,
        ),
      ),
      h('div', { class: 'modal__body' }, statusEl),
      h('div', { class: 'modal__footer' }, cancelBtn, requestBtn),
    );
    dialog = dlg;
    dlg.addEventListener(
      'close',
      () => {
        if (dialog === dlg) dialog = null;
      },
      { once: true },
    );
    cancelBtn.addEventListener('click', () => dlg.close());
    requestBtn.addEventListener('click', () => {
      if (requestBtn.disabled) return;
      cancelBtn.disabled = true;
      requestBtn.disabled = true;
      requestBtn.replaceChildren(iconLabel('check', '요청 보내는 중…'));
      statusEl.textContent = '관리자에게 승인 요청을 보내고 있어요…';
      void loadService()
        .then((svc) => svc.submitAccessRequest())
        .then((result) => {
          if (result.ok) {
            pendingResult = { emailSent: result.emailSent };
            autoPromptFor = account.uid;
            if (dlg.open) dlg.close();
            dialog = null;
            snapshot = {
              status: 'denied',
              account,
              request: {
                email: account.email,
                uid: account.uid,
                displayName: account.displayName,
                requestedAt: Date.now(),
              },
            };
            render();
            return;
          }
          statusEl.textContent = result.message;
          cancelBtn.disabled = false;
          requestBtn.disabled = false;
          requestBtn.replaceChildren(iconLabel('check', '요청'));
          requestBtn.focus();
        })
        .catch((error: unknown) => {
          statusEl.textContent = authErrorMessage(error);
          cancelBtn.disabled = false;
          requestBtn.disabled = false;
          requestBtn.replaceChildren(iconLabel('check', '요청'));
          requestBtn.focus();
        });
    });
    mountDialog(dlg);
    requestBtn.focus();
  };

  function render(): void {
    if (snapshot.status === 'checking') {
      body.replaceChildren(
        h(
          'p',
          { class: 'gate__status', role: 'status', 'aria-live': 'polite' },
          '로그인 상태를 확인하고 있어요…',
        ),
      );
      return;
    }

    if (snapshot.status === 'error') {
      const retryBtn = h('button', { type: 'button', class: 'btn btn--primary btn--lg btn-pulse' }, '다시 시도');
      retryBtn.addEventListener('click', () => window.location.reload());
      const logoutBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '로그아웃');
      logoutBtn.addEventListener('click', () => {
        void switchAccount('로그아웃했어요. 다시 로그인해 주세요.').then(() => window.location.reload());
      });
      body.replaceChildren(
        h('h2', { class: 'gate__heading' }, '교사 로그인을 확인하지 못했어요'),
        h('p', { class: 'gate__text' }, snapshot.message),
        h('div', { class: 'gate__actions' }, retryBtn, logoutBtn),
      );
      return;
    }

    if (snapshot.status === 'signed-out') {
      const shownNotice = notice || snapshot.notice || '';
      const loginBtn = h(
        'button',
        { type: 'button', class: 'btn btn--primary btn--lg google-btn btn-pulse', disabled: busy },
        googleGlyph(),
        h('span', {}, busy ? 'Google 로그인 창 여는 중…' : 'Google 계정으로 로그인'),
      );
      loginBtn.addEventListener('click', () => {
        void startGoogleLogin();
      });
      body.replaceChildren(
        h('h2', { class: 'gate__heading' }, '선생님 Google 로그인'),
        h(
          'p',
          { class: 'gate__text' },
          '관리자가 등록한 Google 계정으로 로그인하면 바로 자습실을 열 수 있어요.',
        ),
        ...(shownNotice
          ? [h('p', { class: 'gate__notice', role: 'status', 'aria-live': 'polite' }, shownNotice)]
          : []),
        h('div', { class: 'gate__actions' }, loginBtn),
      );
      return;
    }

    if (snapshot.status === 'denied') {
      const account = snapshot.account;
      const pending = snapshot.request;
      const accountBox = h(
        'div',
        { class: 'gate__account' },
        h('span', { class: 'gate__account-label' }, 'Google 계정'),
        h('strong', { class: 'gate__account-email' }, account.email),
      );
      const switchBtn = h(
        'button',
        { type: 'button', class: 'btn btn--ghost' },
        iconLabel('users', '다른 계정으로 로그인'),
      );
      switchBtn.addEventListener('click', () => {
        void switchAccount('다른 Google 계정으로 로그인해 주세요.');
      });

      if (pending) {
        const message = pendingResult
          ? accessRequestResultMessage(pendingResult.emailSent)
          : '관리자에게 사용 권한을 요청했어요. 관리자가 승인하면 이 화면이 저절로 열려요.';
        body.replaceChildren(
          h('h2', { class: 'gate__heading' }, '승인을 기다리고 있어요'),
          accountBox,
          h('p', { class: 'gate__notice gate__notice--pending', role: 'status', 'aria-live': 'polite' }, message),
          h(
            'p',
            { class: 'gate__text gate__text--small' },
            '관리자가 승인하면 이 화면이 자동으로 바뀌어요. 잠시만 기다려 주세요.',
          ),
          h('div', { class: 'gate__actions' }, switchBtn),
        );
        return;
      }

      const requestBtn = h(
        'button',
        { type: 'button', class: 'btn btn--primary btn--lg btn-pulse' },
        iconLabel('bell', '관리자에게 사용 권한 요청'),
      );
      requestBtn.addEventListener('click', () => openRequestDialog(account));
      body.replaceChildren(
        h('h2', { class: 'gate__heading' }, '아직 승인되지 않은 계정이에요'),
        accountBox,
        h(
          'p',
          { class: 'gate__text' },
          '관리자가 등록한 Google 계정의 교사만 모각실을 이용할 수 있어요. 관리자에게 사용 권한을 요청해 보세요.',
        ),
        ...(notice
          ? [h('p', { class: 'gate__notice', role: 'status', 'aria-live': 'polite' }, notice)]
          : []),
        h('div', { class: 'gate__actions' }, requestBtn, switchBtn),
      );
      return;
    }

    // approved: onApproved가 자습실을 그릴 때까지 잠깐 보이는 상태
    body.replaceChildren(
      h('h2', { class: 'gate__heading' }, '승인됐어요'),
      h('p', { class: 'gate__status', role: 'status' }, '자습실을 여는 중이에요…'),
    );
  }

  const onChange = (next: AccessSnapshot) => {
    if (reloading) return;
    const prev = snapshot;
    snapshot = next;
    if (next.status === 'approved') {
      closeRequestDialog();
      if (!approvedSeen) {
        approvedSeen = true;
        render();
        handlers.onApproved(next.account);
      }
      return;
    }
    if (next.status === 'denied') {
      if (approvedSeen) {
        // 승인된 사용자가 갑자기 denied가 된 경우(권한 해제 등) — onRevoked/서비스가 처리
        return;
      }
      if (!next.request) {
        if (autoPromptFor !== next.account.uid && !dialog) {
          autoPromptFor = next.account.uid;
          render();
          openRequestDialog(next.account);
          return;
        }
      } else {
        autoPromptFor = next.account.uid;
      }
      render();
      return;
    }
    // signed-out / error / checking
    if (next.status === 'signed-out') {
      autoPromptFor = null;
      pendingResult = null;
      busy = false;
      if (approvedSeen) {
        if (!reloading) {
          reloading = true;
          try {
            sessionStorage.setItem(GATE_NOTICE_KEY, '로그인이 끝났어요. 다시 로그인해 주세요.');
          } catch {
            // ignore
          }
          window.location.reload();
        }
        return;
      }
    }
    if (prev.status !== 'checking' && next.status !== 'checking') closeRequestDialog();
    render();
  };

  const onRevoked = () => {
    if (reloading) return;
    reloading = true;
    try {
      sessionStorage.setItem(
        GATE_NOTICE_KEY,
        '관리자에 의해 이용 권한이 해제됐어요. 다시 이용하려면 관리자에게 승인을 요청해 주세요.',
      );
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render();
  void loadService()
    .then((svc) => {
      if (reloading) return;
      stopWatch = svc.startAccessWatch({ onChange, onRevoked });
    })
    .catch((error: unknown) => {
      onChange({
        status: 'error',
        message: authErrorMessage(error),
      });
    });
  window.addEventListener('pagehide', () => stopWatch?.(), { once: true });
}
