import '../styles/admin.css';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import {
  ADMIN_EMAIL,
  emailKey,
  isAdminEmail,
  isValidTeacherEmail,
  normalizeEmail,
  parseAccessRequestEntry,
  parseTeacherEntry,
  type AccessRequestEntry,
  type TeacherEntry,
} from '../auth/access';
import {
  completeGoogleRedirect,
  getFirebaseRuntimeSync,
  signInWithGoogleSafely,
  signOutAccount,
} from '../auth/firebase-runtime';
import { h, icon, iconLabel } from '../ui/dom';

const GOOGLE_GLYPH = `<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z"/>
  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z"/>
  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.4-11.3-8l-6.6 5.1C9.5 39.6 16.2 44 24 44Z"/>
  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5Z"/>
</svg>`;

function googleGlyph(): HTMLSpanElement {
  const span = h('span', { class: 'google-g' });
  span.innerHTML = GOOGLE_GLYPH;
  return span;
}

function formatWhen(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '시각 정보 없음';
  try {
    return new Date(ms).toLocaleString('ko-KR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

function adminErrorText(error: unknown, fallback: string): string {
  const code = errorCode(error);
  if (/permission|PERMISSION/.test(code)) {
    return '관리자 권한이 없어 처리하지 못했어요. ketarou85@gmail.com 계정으로 로그인했는지 확인해 주세요.';
  }
  if (/network|offline|disconnected|unavailable/i.test(code)) {
    return '네트워크에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요.';
  }
  return `${fallback} 잠시 후 다시 시도해 주세요.`;
}

function parseTeacherMap(raw: unknown): Record<string, TeacherEntry> {
  const out: Record<string, TeacherEntry> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const value of Object.values(raw as Record<string, unknown>)) {
    const entry = parseTeacherEntry(value);
    if (entry) out[emailKey(entry.email)] = entry;
  }
  return out;
}

function parseRequestMap(raw: unknown): Record<string, AccessRequestEntry> {
  const out: Record<string, AccessRequestEntry> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const value of Object.values(raw as Record<string, unknown>)) {
    const entry = parseAccessRequestEntry(value);
    if (entry) out[emailKey(entry.email)] = entry;
  }
  return out;
}

const root = document.getElementById('admin-app');
if (!root) throw new Error('#admin-app root not found');

const runtime = getFirebaseRuntimeSync();
if (!runtime) {
  renderMissingConfig(root);
} else {
  initAdmin(root, runtime.auth, runtime.db);
}

function renderMissingConfig(target: HTMLElement): void {
  target.replaceChildren(
    h(
      'div',
      { class: 'admin-page admin-page--center' },
      h(
        'section',
        { class: 'admin-card--login', 'aria-labelledby': 'admin-missing-title' },
        h(
          'div',
          { class: 'admin-login__brand' },
          h('p', { class: 'admin-eyebrow' }, '모각실 관리자'),
          h('h1', { id: 'admin-missing-title' }, '관리자 페이지'),
        ),
        h(
          'p',
          { class: 'admin-text' },
          '이 빌드에는 Firebase 설정이 없어 관리자 페이지를 열 수 없어요. Firebase 프로젝트 설정을 넣어 배포한 뒤 다시 열어 주세요.',
        ),
        h(
          'p',
          { class: 'admin-footer-link' },
          h('a', { href: './' }, '← 모각실로 돌아가기'),
        ),
      ),
    ),
  );
}

type DashRefs = {
  status: HTMLParagraphElement;
  requestsCount: HTMLSpanElement;
  requestsList: HTMLUListElement;
  teachersList: HTMLUListElement;
  form: HTMLFormElement;
  emailInput: HTMLInputElement;
  emailError: HTMLParagraphElement;
  addBtn: HTMLButtonElement;
  logoutBtn: HTMLButtonElement;
};

function initAdmin(
  target: HTMLElement,
  auth: NonNullable<ReturnType<typeof getFirebaseRuntimeSync>>['auth'],
  db: NonNullable<ReturnType<typeof getFirebaseRuntimeSync>>['db'],
): void {
  let currentUser: User | null = null;
  let dashboardUid: string | null = null;
  let dash: DashRefs | null = null;
  let loginBusy = false;
  let logoutBusy = false;
  let loginNotice = '';
  let loginNoticeIsError = false;
  let unsubTeachers: (() => void) | null = null;
  let unsubRequests: (() => void) | null = null;
  let teachersLoaded = false;
  let requestsLoaded = false;
  let teachersCache: Record<string, TeacherEntry> = {};
  let requestsCache: Record<string, AccessRequestEntry> = {};
  let confirmRemove: string | null = null;
  let busyKey: string | null = null;

  const cleanupSubs = () => {
    if (unsubTeachers) {
      unsubTeachers();
      unsubTeachers = null;
    }
    if (unsubRequests) {
      unsubRequests();
      unsubRequests = null;
    }
    dash = null;
    dashboardUid = null;
    teachersLoaded = false;
    requestsLoaded = false;
    teachersCache = {};
    requestsCache = {};
    confirmRemove = null;
    busyKey = null;
  };

  const setStatus = (text: string, kind: 'ok' | 'error' | 'info' = 'info') => {
    if (!dash) return;
    dash.status.textContent = text;
    dash.status.className = `admin-status${kind === 'info' ? '' : ` admin-status--${kind}`}`;
  };

  const setEmailError = (text: string) => {
    if (!dash) return;
    dash.emailError.textContent = text;
    dash.emailError.hidden = text === '';
    dash.emailInput.setAttribute('aria-invalid', text === '' ? 'false' : 'true');
  };

  const googleLogin = async (onDone: () => void) => {
    if (loginBusy) return;
    loginBusy = true;
    loginNotice = '';
    loginNoticeIsError = false;
    onDone();
    try {
      const result = await signInWithGoogleSafely(auth);
      loginBusy = false;
      if (!result.ok) {
        loginNotice = result.message;
        loginNoticeIsError = true;
        onDone();
        return;
      }
      if (!result.redirected && !currentUser) onDone();
    } catch (error) {
      loginBusy = false;
      loginNotice =
        errorCode(error) === 'auth/network-request-failed'
          ? '네트워크에 연결할 수 없어 Google 로그인을 하지 못했어요.'
          : 'Google 로그인을 하지 못했어요. 잠시 후 다시 시도해 주세요.';
      loginNoticeIsError = true;
      onDone();
    }
  };

  const renderLogin = () => {
    cleanupSubs();
    const googleBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--primary btn--lg google-btn btn-pulse',
        disabled: loginBusy,
      },
      googleGlyph(),
      h('span', {}, loginBusy ? 'Google 로그인 창 여는 중…' : '관리자 Google 계정으로 로그인'),
    );
    googleBtn.addEventListener('click', () => {
      void googleLogin(renderLogin);
    });
    target.replaceChildren(
      h(
        'div',
        { class: 'admin-page admin-page--center' },
        h(
          'main',
          { class: 'admin-card--login', id: 'main-content', 'aria-labelledby': 'admin-login-title' },
          h(
            'div',
            { class: 'admin-login__brand' },
            h('p', { class: 'admin-eyebrow' }, '모각실 관리자'),
            h('h1', { id: 'admin-login-title' }, '교사 계정 관리'),
            h(
              'p',
              { class: 'admin-text' },
              `관리자(${ADMIN_EMAIL}) Google 계정으로 로그인하면 교사 허용 목록을 관리할 수 있어요.`,
            ),
          ),
          ...(loginNotice
            ? [
                h(
                  'p',
                  {
                    class: `admin-notice${loginNoticeIsError ? ' admin-notice--error' : ''}`,
                    role: 'status',
                    'aria-live': 'polite',
                  },
                  loginNotice,
                ),
              ]
            : []),
          h('div', { class: 'admin-actions' }, googleBtn),
          h('p', { class: 'admin-footer-link' }, h('a', { href: './' }, '← 모각실로 돌아가기')),
        ),
      ),
    );
  };

  const renderDenied = (user: User) => {
    cleanupSubs();
    const email = normalizeEmail(user.email);
    const switchBtn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn--lg btn-pulse' },
      iconLabel('users', '다른 계정으로 로그인'),
    );
    switchBtn.addEventListener('click', () => {
      loginNotice = '다른 관리자 계정으로 로그인해 주세요.';
      loginNoticeIsError = false;
      void signOutAccount(auth);
    });
    target.replaceChildren(
      h(
        'div',
        { class: 'admin-page admin-page--center' },
        h(
          'main',
          { class: 'admin-card--login', id: 'main-content', 'aria-labelledby': 'admin-denied-title' },
          h(
            'div',
            { class: 'admin-login__brand' },
            h('p', { class: 'admin-eyebrow' }, '모각실 관리자'),
            h('h1', { id: 'admin-denied-title' }, '관리자 계정이 아니에요'),
          ),
          h(
            'div',
            { class: 'admin-account' },
            h('span', { class: 'admin-account__label' }, '로그인한 Google 계정'),
            h('strong', { class: 'admin-account__email' }, email || '(이메일 없음)'),
          ),
          h(
            'p',
            { class: 'admin-text' },
            `${ADMIN_EMAIL} 관리자 계정만 이 페이지를 쓸 수 있어요. 다른 관리자 계정으로 로그인해 주세요.`,
          ),
          ...(loginNotice
            ? [
                h(
                  'p',
                  { class: 'admin-notice', role: 'status' },
                  loginNotice,
                ),
              ]
            : []),
          h(
            'div',
            { class: 'admin-actions' },
            switchBtn,
            h('a', { class: 'btn btn--ghost btn--lg', href: './' }, '모각실로 돌아가기'),
          ),
        ),
      ),
    );
  };

  const renderRequests = () => {
    if (!dash) return;
    if (!requestsLoaded) {
      dash.requestsCount.textContent = '';
      dash.requestsList.replaceChildren(
        h('li', { class: 'admin-empty' }, '승인 대기 요청을 불러오는 중…'),
      );
      return;
    }
    const list = Object.values(requestsCache).sort((a, b) => a.requestedAt - b.requestedAt);
    dash.requestsCount.textContent = list.length > 0 ? `${list.length}건 대기` : '대기 없음';
    if (list.length === 0) {
      dash.requestsList.replaceChildren(
        h('li', { class: 'admin-empty' }, '대기 중인 승인 요청이 없어요.'),
      );
      return;
    }
    dash.requestsList.replaceChildren(
      ...list.map((entry) => {
        const key = emailKey(entry.email);
        const disabled = busyKey !== null;
        const approveBtn = h(
          'button',
          { type: 'button', class: 'btn btn--primary btn--sm', disabled },
          iconLabel('check', '승인'),
        );
        approveBtn.addEventListener('click', () => {
          void approveRequest(entry);
        });
        const rejectBtn = h(
          'button',
          { type: 'button', class: 'btn btn--ghost btn--sm', disabled },
          iconLabel('close', '요청 삭제'),
        );
        rejectBtn.addEventListener('click', () => {
          void rejectRequest(entry);
        });
        const metaParts = [];
        if (entry.displayName) metaParts.push(entry.displayName);
        metaParts.push(`요청 ${formatWhen(entry.requestedAt)}`);
        return h(
          'li',
          { class: 'admin-row', 'data-email': entry.email, 'data-key': key },
          h(
            'div',
            { class: 'admin-row__main' },
            h('strong', { class: 'admin-row__email' }, entry.email),
            h('span', { class: 'admin-badge admin-badge--pending' }, '승인 대기'),
            h('span', { class: 'admin-row__meta' }, metaParts.join(' · ')),
          ),
          h('div', { class: 'admin-row__actions' }, approveBtn, rejectBtn),
        );
      }),
    );
  };

  const renderTeachers = () => {
    if (!dash) return;
    if (!teachersLoaded) {
      dash.teachersList.replaceChildren(
        h('li', { class: 'admin-empty' }, '등록된 교사를 불러오는 중…'),
      );
      return;
    }
    const adminRow = h(
      'li',
      { class: 'admin-row admin-row--admin' },
      h(
        'div',
        { class: 'admin-row__main' },
        h('strong', { class: 'admin-row__email' }, ADMIN_EMAIL),
        h('span', { class: 'admin-badge' }, '관리자 · 항상 허용'),
      ),
      h('span', { class: 'admin-row__meta' }, '관리자 계정은 삭제할 수 없어요'),
    );
    const entries = Object.values(teachersCache).sort((a, b) => a.email.localeCompare(b.email));
    const rows = entries.map((entry) => {
      const key = emailKey(entry.email);
      const disabled = busyKey !== null;
      const actions = h('div', { class: 'admin-row__actions' });
      if (confirmRemove === entry.email) {
        const confirmBtn = h(
          'button',
          { type: 'button', class: 'btn btn--danger btn--sm', disabled },
          iconLabel('trash', '정말 삭제'),
        );
        confirmBtn.addEventListener('click', () => {
          void removeTeacher(entry);
        });
        const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost btn--sm' }, '취소');
        cancelBtn.addEventListener('click', () => {
          confirmRemove = null;
          renderTeachers();
        });
        actions.append(confirmBtn, cancelBtn);
      } else {
        const removeBtn = h(
          'button',
          { type: 'button', class: 'btn btn--danger-ghost btn--sm', disabled },
          iconLabel('trash', '삭제'),
        );
        removeBtn.addEventListener('click', () => {
          confirmRemove = entry.email;
          renderTeachers();
        });
        actions.append(removeBtn);
      }
      return h(
        'li',
        { class: 'admin-row', 'data-email': entry.email, 'data-key': key },
        h(
          'div',
          { class: 'admin-row__main' },
          h('strong', { class: 'admin-row__email' }, entry.email),
          h('span', { class: 'admin-row__meta' }, `등록 ${formatWhen(entry.addedAt)}`),
        ),
        actions,
      );
    });
    dash.teachersList.replaceChildren(
      adminRow,
      ...(rows.length > 0
        ? rows
        : [
            h(
              'li',
              { class: 'admin-empty' },
              '아직 등록된 교사가 없어요. 위에서 이메일을 추가하거나 승인 대기 요청을 승인해 주세요.',
            ),
          ]),
    );
  };

  const saveTeacher = async (email: string, key: string) => {
    if (!currentUser?.email) throw new Error('not-admin');
    await set(ref(db, `teachers/${key}`), {
      email,
      active: true,
      addedAt: serverTimestamp(),
      addedBy: normalizeEmail(currentUser.email),
    });
    if (requestsCache[key]) {
      await remove(ref(db, `accessRequests/${key}`)).catch(() => undefined);
    }
  };

  const onAddTeacher = async () => {
    if (!dash || busyKey !== null) return;
    const email = normalizeEmail(dash.emailInput.value);
    setEmailError('');
    if (!isValidTeacherEmail(email)) {
      setEmailError('올바른 Google 이메일 주소를 입력해 주세요. 예: teacher@gmail.com');
      dash.emailInput.focus();
      return;
    }
    if (isAdminEmail(email)) {
      setEmailError('관리자 계정은 항상 허용돼요. 따로 등록하지 않아도 돼요.');
      return;
    }
    const key = emailKey(email);
    if (teachersCache[key]) {
      setStatus(`${email} 계정은 이미 등록된 교사예요.`, 'info');
      dash.emailInput.value = '';
      return;
    }
    busyKey = 'add';
    dash.addBtn.disabled = true;
    dash.addBtn.replaceChildren(iconLabel('plus', '등록 중…'));
    try {
      await saveTeacher(email, key);
      dash.emailInput.value = '';
      setStatus(
        `${email} 계정을 교사로 등록했어요. 이제 이 Google 계정으로 모각실을 이용할 수 있어요.`,
        'ok',
      );
    } catch (error) {
      setStatus(adminErrorText(error, '교사 계정을 등록하지 못했어요.'), 'error');
    } finally {
      busyKey = null;
      if (dash) {
        dash.addBtn.disabled = false;
        dash.addBtn.replaceChildren(iconLabel('plus', '교사 추가'));
      }
      renderRequests();
      renderTeachers();
    }
  };

  const approveRequest = async (entry: AccessRequestEntry) => {
    if (busyKey !== null) return;
    const key = emailKey(entry.email);
    busyKey = `approve:${key}`;
    renderRequests();
    renderTeachers();
    try {
      if (teachersCache[key]) {
        await remove(ref(db, `accessRequests/${key}`));
        setStatus(`${entry.email} 계정은 이미 등록된 교사예요. 대기 요청만 정리했어요.`, 'info');
      } else {
        await saveTeacher(entry.email, key);
        setStatus(
          `${entry.email} 계정을 교사로 승인했어요. 이제 이 계정으로 모각실을 이용할 수 있어요.`,
          'ok',
        );
      }
    } catch (error) {
      setStatus(adminErrorText(error, '승인 요청을 처리하지 못했어요.'), 'error');
    } finally {
      busyKey = null;
      renderRequests();
      renderTeachers();
    }
  };

  const rejectRequest = async (entry: AccessRequestEntry) => {
    if (busyKey !== null) return;
    const key = emailKey(entry.email);
    busyKey = `reject:${key}`;
    renderRequests();
    try {
      await remove(ref(db, `accessRequests/${key}`));
      setStatus(`${entry.email} 계정의 승인 요청을 삭제했어요.`, 'ok');
    } catch (error) {
      setStatus(adminErrorText(error, '승인 요청을 삭제하지 못했어요.'), 'error');
    } finally {
      busyKey = null;
      renderRequests();
    }
  };

  const removeTeacher = async (entry: TeacherEntry) => {
    if (busyKey !== null) return;
    const key = emailKey(entry.email);
    busyKey = `remove:${key}`;
    renderTeachers();
    try {
      await remove(ref(db, `teachers/${key}`));
      confirmRemove = null;
      setStatus(
        `${entry.email} 계정의 이용 권한을 해제했어요. 이제 이 계정으로는 모각실을 이용할 수 없어요.`,
        'ok',
      );
    } catch (error) {
      setStatus(adminErrorText(error, '교사 계정을 삭제하지 못했어요.'), 'error');
    } finally {
      busyKey = null;
      renderTeachers();
    }
  };

  const subscribeData = () => {
    if (unsubTeachers) unsubTeachers();
    if (unsubRequests) unsubRequests();
    teachersLoaded = false;
    requestsLoaded = false;
    teachersCache = {};
    requestsCache = {};
    unsubTeachers = onValue(
      ref(db, 'teachers'),
      (snap) => {
        teachersCache = parseTeacherMap(snap.val());
        teachersLoaded = true;
        renderTeachers();
      },
      (error) => {
        teachersLoaded = true;
        teachersCache = {};
        renderTeachers();
        setStatus(adminErrorText(error, '교사 목록을 불러오지 못했어요.'), 'error');
      },
    );
    unsubRequests = onValue(
      ref(db, 'accessRequests'),
      (snap) => {
        requestsCache = parseRequestMap(snap.val());
        requestsLoaded = true;
        renderRequests();
      },
      (error) => {
        requestsLoaded = true;
        requestsCache = {};
        renderRequests();
        setStatus(adminErrorText(error, '승인 대기 요청을 불러오지 못했어요.'), 'error');
      },
    );
  };

  const renderDashboard = (user: User) => {
    cleanupSubs();
    dashboardUid = user.uid;
    const adminEmail = normalizeEmail(user.email);

    const status = h('p', { id: 'admin-status', class: 'admin-status', role: 'status', 'aria-live': 'polite' });
    const requestsCount = h('span', { id: 'requests-count', class: 'admin-count', 'aria-live': 'polite' });
    const requestsList = h('ul', {
      class: 'admin-list',
      id: 'requests-list',
      'aria-label': '승인 대기 요청 목록',
    });
    const teachersList = h('ul', {
      class: 'admin-list',
      id: 'teachers-list',
      'aria-label': '등록된 교사 목록',
    });
    const emailInput = h('input', {
      id: 'teacher-email',
      class: 'input',
      type: 'email',
      inputmode: 'email',
      autocomplete: 'off',
      autocapitalize: 'none',
      spellcheck: 'false',
      placeholder: 'teacher@gmail.com',
      'aria-describedby': 'teacher-email-hint teacher-email-error',
      'aria-invalid': 'false',
      required: true,
    });
    const emailError = h('p', {
      id: 'teacher-email-error',
      class: 'field__error',
      role: 'alert',
      hidden: true,
    });
    const addBtn = h(
      'button',
      { type: 'submit', class: 'btn btn--primary', id: 'add-teacher-btn' },
      iconLabel('plus', '교사 추가'),
    );
    const form = h(
      'form',
      { class: 'admin-add-form', id: 'add-teacher-form', novalidate: true },
      h('label', { class: 'admin-label', for: 'teacher-email' }, '교사 Google 이메일'),
      h('div', { class: 'admin-add-row' }, emailInput, addBtn),
      h(
        'p',
        { class: 'field__hint', id: 'teacher-email-hint' },
        '관리자가 등록한 Google 계정의 교사만 모각실을 이용할 수 있어요. 등록 즉시 이용할 수 있어요.',
      ),
      emailError,
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void onAddTeacher();
    });
    emailInput.addEventListener('input', () => setEmailError(''));

    const logoutBtn = h(
      'button',
      { type: 'button', class: 'btn btn--outline btn--sm', id: 'admin-logout-btn' },
      iconLabel('close', '로그아웃'),
    );
    logoutBtn.addEventListener('click', () => {
      if (logoutBusy) return;
      logoutBusy = true;
      logoutBtn.disabled = true;
      loginNotice = '로그아웃했어요. 관리자 계정으로 다시 로그인해 주세요.';
      loginNoticeIsError = false;
      void signOutAccount(auth).finally(() => {
        logoutBusy = false;
      });
    });

    const topbar = h(
      'header',
      { class: 'admin-topbar' },
      h(
        'a',
        { class: 'admin-brand', href: './' },
        h('span', { class: 'admin-brand__mark', 'aria-hidden': 'true' }, icon('sprout')),
        h('span', {}, '모각실 ', h('small', {}, '관리자')),
      ),
      h(
        'div',
        { class: 'admin-topbar__right' },
        h('span', { class: 'admin-user', title: '관리자 계정' }, adminEmail),
        h('a', { class: 'btn btn--ghost btn--sm', href: './' }, '모각실로'),
        logoutBtn,
      ),
    );

    const main = h(
      'main',
      { class: 'admin-main', id: 'main-content' },
      h(
        'div',
        { class: 'admin-intro' },
        h('p', { class: 'admin-eyebrow' }, '관리자 페이지'),
        h('h1', {}, '교사 계정 관리'),
        h(
          'p',
          {},
          '관리자가 등록한 Google 계정의 교사만 모각실을 이용할 수 있어요. 등록을 해제하면 그 계정은 바로 이용할 수 없어요.',
        ),
      ),
      status,
      h(
        'section',
        { class: 'admin-card', 'aria-labelledby': 'requests-title' },
        h(
          'div',
          { class: 'admin-card__head' },
          h(
            'div',
            {},
            h('h2', { id: 'requests-title' }, '승인 대기 요청'),
            h(
              'p',
              {},
              '새 교사가 사용 권한을 요청하면 여기에 표시돼요. 승인하면 바로 교사로 등록돼요.',
            ),
          ),
          requestsCount,
        ),
        requestsList,
      ),
      h(
        'section',
        { class: 'admin-card', 'aria-labelledby': 'teachers-title' },
        h(
          'div',
          { class: 'admin-card__head' },
          h(
            'div',
            {},
            h('h2', { id: 'teachers-title' }, '등록된 교사'),
            h(
              'p',
              {},
              '관리자 계정은 항상 이용할 수 있고, 아래에 등록한 Google 계정의 교사도 모각실을 이용할 수 있어요.',
            ),
          ),
        ),
        form,
        teachersList,
      ),
    );

    target.replaceChildren(h('div', { class: 'admin-page' }, topbar, main));
    dash = {
      status,
      requestsCount,
      requestsList,
      teachersList,
      form,
      emailInput,
      emailError,
      addBtn,
      logoutBtn,
    };
    renderRequests();
    renderTeachers();
    subscribeData();
  };

  void completeGoogleRedirect(auth).then((message) => {
    if (!message) return;
    loginNotice = message;
    loginNoticeIsError = true;
    if (!currentUser) renderLogin();
  });

  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    loginBusy = false;
    if (!user) {
      renderLogin();
      return;
    }
    if (user.isAnonymous) {
      loginNotice = '관리자 Google 계정으로 로그인해 주세요.';
      loginNoticeIsError = false;
      renderLogin();
      void signOutAccount(auth);
      return;
    }
    if (user.emailVerified && user.email && isAdminEmail(user.email)) {
      if (dashboardUid === user.uid && dash) return;
      loginNotice = '';
      loginNoticeIsError = false;
      renderDashboard(user);
      return;
    }
    renderDenied(user);
  });
}
