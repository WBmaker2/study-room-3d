export type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  appId: string;
  useEmulator: boolean;
};

type EnvRecord = Record<string, string | undefined>;

/** VITE_FIREBASE_* 환경 변수가 모두 있을 때만 실시간 방이 켜진다. 없으면 Phase 1 로컬 모드. */
export function getFirebaseConfig(): FirebaseWebConfig | null {
  const env = (import.meta.env ?? {}) as EnvRecord;
  const apiKey = env.VITE_FIREBASE_API_KEY;
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN;
  const databaseURL = env.VITE_FIREBASE_DATABASE_URL;
  const projectId = env.VITE_FIREBASE_PROJECT_ID;
  const appId = env.VITE_FIREBASE_APP_ID;
  if (!apiKey || !authDomain || !databaseURL || !projectId || !appId) return null;
  return {
    apiKey,
    authDomain,
    databaseURL,
    projectId,
    appId,
    useEmulator: env.VITE_FIREBASE_EMULATOR === '1',
  };
}

export function isRealtimeConfigured(): boolean {
  return getFirebaseConfig() !== null;
}
