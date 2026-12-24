import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, type Database } from 'firebase/database';
import { getFirebaseConfig, type FirebaseWebConfig } from '../realtime/config';

export type FirebaseRuntime = {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  config: FirebaseWebConfig;
};

const authEmulatorConnected = new WeakSet<object>();
const databaseEmulatorConnected = new WeakSet<object>();

/**
 * 기본 Firebase 앱([DEFAULT])을 한 번만 만들고 Auth·Realtime Database를 돌려준다.
 * 메인 사이트(교사 로그인·방)와 관리자 페이지가 같은 기본 앱 이름을 써서
 * 같은 출처에서 Google 로그인 세션을 공유한다.
 */
export function getFirebaseRuntimeSync(): FirebaseRuntime | null {
  const config = getFirebaseConfig();
  if (!config) return null;
  const app =
    getApps().find((candidate) => candidate.name === '[DEFAULT]') ??
    initializeApp({
      apiKey: config.apiKey,
      authDomain: config.authDomain,
      databaseURL: config.databaseURL,
      projectId: config.projectId,
      appId: config.appId,
    });
  const auth = getAuth(app);
  if (
    config.useEmulator &&
    !authEmulatorConnected.has(auth) &&
    !(auth as unknown as { emulatorConfig?: unknown }).emulatorConfig
  ) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    authEmulatorConnected.add(auth);
  }
  const db = getDatabase(app);
  if (config.useEmulator && !databaseEmulatorConnected.has(db)) {
    try {
      connectDatabaseEmulator(db, '127.0.0.1', 9000);
    } catch {
      // 이미 연결된 경우(개발 HMR 등)는 그대로 쓴다
    }
    databaseEmulatorConnected.add(db);
  }
  return { app, auth, db, config };
}

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

export function googleAuthErrorMessage(error: unknown): string {
  const code = errorCode(error);
  if (/popup-closed-by-user|cancelled-popup-request/.test(code)) return 'Google 로그인이 취소됐어요.';
  if (/popup-blocked/.test(code)) {
    return '로그인 창이 차단됐어요. 브라우저의 팝업 차단을 풀고 다시 시도해 주세요.';
  }
  if (/unauthorized-domain/.test(code)) {
    return '지금 주소에서는 Google 로그인을 쓸 수 없어요. 관리자에게 배포 주소를 알려 주세요.';
  }
  if (/operation-not-allowed/.test(code)) return '교사 Google 로그인이 켜져 있지 않아요.';
  if (/network-request-failed/.test(code)) {
    return '네트워크에 연결할 수 없어 Google 로그인을 하지 못했어요.';
  }
  if (/account-exists-with-different-credential/.test(code)) {
    return '다른 방식으로 가입된 계정이에요. Google 계정으로 다시 시도해 주세요.';
  }
  return 'Google 로그인을 하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export type GoogleLoginResult = { ok: true; redirected?: boolean } | { ok: false; message: string };

/** Google 계정 선택 창을 연다. 팝업이 막히면 리디렉션 방식으로 넘어간다. */
export async function signInWithGoogleSafely(auth: Auth): Promise<GoogleLoginResult> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
    return { ok: true };
  } catch (error) {
    const code = errorCode(error);
    if (/popup-blocked|operation-not-supported-in-this-environment/.test(code)) {
      try {
        await signInWithRedirect(auth, provider);
        return { ok: true, redirected: true };
      } catch (redirectError) {
        return { ok: false, message: googleAuthErrorMessage(redirectError) };
      }
    }
    return { ok: false, message: googleAuthErrorMessage(error) };
  }
}

/** 리디렉션 로그인으로 돌아온 경우 결과를 마무리한다. 오류가 있으면 안내 문구를 돌려준다. */
export async function completeGoogleRedirect(auth: Auth): Promise<string | null> {
  try {
    await getRedirectResult(auth);
    return null;
  } catch (error) {
    return googleAuthErrorMessage(error);
  }
}

export async function signOutAccount(auth: Auth): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // 이미 로그아웃 상태
  }
}

/**
 * 방 기능에 쓸 사용자를 준비한다.
 * - 승인된 교사(Google 로그인)가 있으면 그 계정을 그대로 쓴다.
 * - 교사 로그인 없이 방 코드 링크로 들어온 학생은 익명 로그인을 쓴다.
 */
export async function ensureRoomUser(auth: Auth): Promise<string> {
  const current = auth.currentUser;
  if (current) return current.uid;
  const credential = await signInAnonymously(auth);
  return credential.user.uid;
}
