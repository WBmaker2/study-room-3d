import { onAuthStateChanged, type User } from 'firebase/auth';
import { onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import {
  buildTeacherIdentity,
  emailKey,
  isApprovedTeacherEntry,
  isAdminEmail,
  isValidTeacherEmail,
  normalizeEmail,
  parseAccessRequestEntry,
  type AccessRequestEntry,
  type TeacherIdentity,
} from './access';
import {
  completeGoogleRedirect,
  getFirebaseRuntimeSync,
  signInWithGoogleSafely,
  signOutAccount,
  type GoogleLoginResult,
} from './firebase-runtime';
import {
  ACCESS_REQUEST_ENDPOINT,
  buildAccessRequestEmail,
  isFormSubmitSuccess,
} from './request-email';

export type AccessSnapshot =
  | { status: 'checking' }
  | { status: 'signed-out'; notice?: string }
  | { status: 'approved'; account: TeacherIdentity }
  | { status: 'denied'; account: TeacherIdentity; request: AccessRequestEntry | null }
  | { status: 'error'; message: string };

export type AccessWatchHandlers = {
  onChange(snapshot: AccessSnapshot): void;
  onRevoked(account: TeacherIdentity): void;
};

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

function accessErrorText(error: unknown, fallback: string): string {
  const code = errorCode(error);
  if (/network|offline|disconnected|unavailable/i.test(code)) {
    return '네트워크에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요.';
  }
  if (/permission|PERMISSION/.test(code) || errorCode(error) === '') {
    return fallback;
  }
  return fallback;
}

function adminPageUrl(): string {
  try {
    const base = import.meta.env.BASE_URL || '/';
    return new URL(`${base}admin.html`, window.location.origin).toString();
  } catch {
    return '';
  }
}

/**
 * 교사 로그인·허용 목록 상태를 실시간으로 지켜본다.
 * - 관리자는 항상 승인
 * - 그 외 Google 계정은 /teachers/{emailKey}의 active 값으로 승인 여부 판단
 * - 승인된 뒤 관리자가 목록에서 빼면 onRevoked 호출
 */
export function startAccessWatch(handlers: AccessWatchHandlers): () => void {
  const runtime = getFirebaseRuntimeSync();
  if (!runtime) {
    handlers.onChange({
      status: 'error',
      message: 'Firebase 설정이 없어 교사 로그인을 사용할 수 없어요.',
    });
    return () => undefined;
  }
  const { auth, db } = runtime;
  let generation = 0;
  let approvedUid: string | null = null;
  let subs: Array<() => void> = [];
  let last: AccessSnapshot = { status: 'checking' };
  let stopped = false;

  const emit = (snapshot: AccessSnapshot) => {
    if (stopped) return;
    last = snapshot;
    handlers.onChange(snapshot);
  };

  const clearSubs = () => {
    for (const unsub of subs) {
      try {
        unsub();
      } catch {
        // 이미 해지됨
      }
    }
    subs = [];
  };

  void completeGoogleRedirect(auth).then((message) => {
    if (!message) return;
    if (last.status === 'checking' || last.status === 'signed-out') {
      emit({ status: 'signed-out', notice: message });
    }
  });

  const handleUser = (user: User | null) => {
    const gen = ++generation;
    clearSubs();
    if (!user) {
      approvedUid = null;
      emit({ status: 'signed-out' });
      return;
    }
    if (user.isAnonymous) {
      approvedUid = null;
      emit({ status: 'signed-out' });
      void signOutAccount(auth);
      return;
    }
    const account = buildTeacherIdentity({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    });
    if (!account || !user.emailVerified) {
      approvedUid = null;
      emit({ status: 'signed-out', notice: '이메일이 확인된 Google 계정으로 로그인해 주세요.' });
      void signOutAccount(auth);
      return;
    }
    if (isAdminEmail(account.email)) {
      approvedUid = user.uid;
      emit({ status: 'approved', account });
      return;
    }

    let teacherApproved: boolean | undefined;
    let requestEntry: AccessRequestEntry | null | undefined;
    let requestWatchStop: (() => void) | null = null;
    const key = emailKey(account.email);

    const stopRequestWatch = () => {
      const stop = requestWatchStop;
      requestWatchStop = null;
      stop?.();
    };

    const evaluate = () => {
      if (stopped || gen !== generation) return;
      if (teacherApproved === undefined) return;
      if (teacherApproved) {
        if (approvedUid !== user.uid) {
          approvedUid = user.uid;
          // 승인된 뒤에는 승인 요청 노드를 더 지켜보지 않는다(해제 감지는 teachers만 구독).
          stopRequestWatch();
          emit({ status: 'approved', account });
        }
        return;
      }
      if (approvedUid === user.uid) {
        approvedUid = null;
        handlers.onRevoked(account);
        void signOutAccount(auth);
        return;
      }
      if (requestEntry === undefined) return;
      emit({ status: 'denied', account, request: requestEntry });
    };

    subs.push(
      onValue(
        ref(db, `teachers/${key}`),
        (snap) => {
          if (gen !== generation) return;
          teacherApproved = isApprovedTeacherEntry(account.email, snap.val());
          evaluate();
        },
        () => {
          if (gen !== generation) return;
          emit({
            status: 'error',
            message: '선생님 승인 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
          });
        },
      ),
    );
    let requestActive = true;
    const requestUnsub = onValue(
      ref(db, `accessRequests/${key}`),
      (snap) => {
        if (gen !== generation) return;
        requestEntry = parseAccessRequestEntry(snap.val());
        evaluate();
      },
      () => {
        if (gen !== generation) return;
        emit({
          status: 'error',
          message: '승인 요청 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
        });
      },
    );
    const cancelRequestWatch = () => {
      if (!requestActive) return;
      requestActive = false;
      requestUnsub();
      if (requestWatchStop === cancelRequestWatch) requestWatchStop = null;
    };
    requestWatchStop = cancelRequestWatch;
    subs.push(cancelRequestWatch);
  };

  const unsubscribe = onAuthStateChanged(auth, handleUser);

  return () => {
    stopped = true;
    unsubscribe();
    clearSubs();
  };
}

/** 로그인 화면의 Google 로그인 버튼 동작. */
export async function beginGoogleLogin(): Promise<GoogleLoginResult> {
  const runtime = getFirebaseRuntimeSync();
  if (!runtime) {
    return { ok: false, message: 'Firebase 설정이 없어 Google 로그인을 사용할 수 없어요.' };
  }
  return signInWithGoogleSafely(runtime.auth);
}

export async function signOutCurrent(): Promise<void> {
  const runtime = getFirebaseRuntimeSync();
  if (!runtime) return;
  await signOutAccount(runtime.auth);
}

export type AccessRequestSubmitResult =
  | { ok: true; emailSent: boolean }
  | { ok: false; message: string };

/**
 * 승인 대기 교사의 요청을 Realtime Database에 남기고, 관리자 이메일로 요청 메일을 보낸다.
 * 메일 발송(FormSubmit)이 실패해도 요청 자체는 DB에 남아 관리자 페이지 대기 목록에 표시된다.
 */
export async function submitAccessRequest(): Promise<AccessRequestSubmitResult> {
  const runtime = getFirebaseRuntimeSync();
  const user = runtime?.auth.currentUser;
  if (!runtime || !user || !user.email || !user.emailVerified) {
    return { ok: false, message: 'Google 로그인 정보를 찾지 못했어요. 다시 로그인해 주세요.' };
  }
  const email = normalizeEmail(user.email);
  if (!isValidTeacherEmail(email)) {
    return { ok: false, message: '이 계정의 이메일로는 승인 요청을 보낼 수 없어요. 관리자에게 문의해 주세요.' };
  }
  const key = emailKey(email);
  const requestedAt = Date.now();
  const displayName = (user.displayName ?? '').trim().slice(0, 40);
  try {
    await set(ref(runtime.db, `accessRequests/${key}`), {
      email,
      uid: user.uid,
      displayName,
      requestedAt: serverTimestamp(),
    });
  } catch (error) {
    return {
      ok: false,
      message: accessErrorText(
        error,
        '승인 요청을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
      ),
    };
  }

  let emailSent = false;
  if (runtime.config.useEmulator) {
    // 에뮬레이터 테스트에서는 실제 메일을 보내지 않는다.
    emailSent = true;
  } else if (ACCESS_REQUEST_ENDPOINT) {
    try {
      const { payload } = buildAccessRequestEmail({
        email,
        displayName,
        requestedAt,
        adminUrl: adminPageUrl(),
      });
      const response = await fetch(ACCESS_REQUEST_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const body: unknown = await response.json().catch(() => null);
      emailSent = response.ok && isFormSubmitSuccess(body);
    } catch {
      emailSent = false;
    }
  }
  return { ok: true, emailSent };
}

export type AdminAccessService = {
  addTeacher(email: string, addedBy: string): Promise<void>;
  removeTeacher(email: string): Promise<void>;
  removeAccessRequest(email: string): Promise<void>;
};

/** 관리자 페이지에서 쓰는 허용 목록 쓰기 함수 (보안 규칙으로 관리자만 허용됨). */
export function createAdminAccessService(): AdminAccessService {
  const runtime = getFirebaseRuntimeSync();
  if (!runtime) throw new Error('not-configured');
  const { db } = runtime;
  return {
    async addTeacher(email, addedBy) {
      const normalized = normalizeEmail(email);
      await set(ref(db, `teachers/${emailKey(normalized)}`), {
        email: normalized,
        active: true,
        addedAt: serverTimestamp(),
        addedBy,
      });
    },
    async removeTeacher(email) {
      const normalized = normalizeEmail(email);
      await remove(ref(db, `teachers/${emailKey(normalized)}`));
    },
    async removeAccessRequest(email) {
      const normalized = normalizeEmail(email);
      await remove(ref(db, `accessRequests/${emailKey(normalized)}`));
    },
  };
}
