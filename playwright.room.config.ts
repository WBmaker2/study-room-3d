import { defineConfig, devices } from '@playwright/test';

// Firebase 에뮬레이터(auth 9099, database 9000)가 떠 있는 상태에서 실행한다.
// 실행: JAVA_HOME=<jdk> npm run e2e:rooms  (firebase emulators:exec가 감싸서 실행)
const EMULATOR_ENV = [
  'VITE_FIREBASE_API_KEY=demo-api-key',
  'VITE_FIREBASE_AUTH_DOMAIN=demo-mogaksil.firebaseapp.com',
  'VITE_FIREBASE_DATABASE_URL=https://demo-mogaksil-default-rtdb.firebaseio.com',
  'VITE_FIREBASE_PROJECT_ID=demo-mogaksil',
  'VITE_FIREBASE_APP_ID=1:1234567890:web:demo-mogaksil',
  'VITE_FIREBASE_EMULATOR=1',
  // admin@example.com의 SHA-256 값 (시험 전용)
  'VITE_TEST_ADMIN_EMAIL_SHA256=258d8dc916db8cea2cafb6c3cd0cb0246efe061421dbd83ec3a350428cabda4f',
].join(' ');

export default defineConfig({
  testDir: './tests/rooms',
  timeout: 90_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4181',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1100, height: 900 } },
    },
  ],
  webServer: {
    command: `${EMULATOR_ENV} npx vite build && ${EMULATOR_ENV} npx vite preview --host 127.0.0.1 --port 4181 --strictPort`,
    url: 'http://127.0.0.1:4181',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
