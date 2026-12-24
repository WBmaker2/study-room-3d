import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = dirname(fileURLToPath(import.meta.url));

/**
 * 프로덕션 빌드에만 CSP 메타를 넣는다 (개발 서버 HMR이 막히지 않도록).
 * 기본은 Phase 1처럼 self만 허용하고, Firebase 설정이 있는 빌드에서만 Firebase·에뮬레이터 출처를 연다.
 */
function buildCsp(env: Record<string, string | undefined>): string {
  const firebaseConfigured = Boolean(
    env.VITE_FIREBASE_API_KEY &&
      env.VITE_FIREBASE_DATABASE_URL &&
      env.VITE_FIREBASE_PROJECT_ID,
  );
  const emulator = env.VITE_FIREBASE_EMULATOR === '1';
  const connect = ["'self'"];
  const frame = ["'self'"];
  const script = ["'self'"];
  if (firebaseConfigured) {
    // Firebase Auth 팝업 로그인이 iframe 연결에 gapi 스크립트를 불러온다
    script.push('https://apis.google.com');
    if (emulator) {
      connect.push('http://127.0.0.1:9099', 'http://127.0.0.1:9000', 'ws://127.0.0.1:9000');
      frame.push('http://127.0.0.1:9099');
    } else {
      connect.push(
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com',
        'https://firebaseinstallations.googleapis.com',
        'https://*.firebaseio.com',
        'wss://*.firebaseio.com',
        'https://*.firebasedatabase.app',
        'wss://*.firebasedatabase.app',
        'https://formsubmit.co',
      );
      // Google 로그인 팝업은 Firebase Auth 도메인에서 열린다
      const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN;
      if (authDomain) frame.push(`https://${authDomain}`);
      frame.push('https://accounts.google.com');
    }
  }
  return (
    `default-src 'self'; script-src ${script.join(' ')}; style-src 'self'; img-src 'self' data: blob:; ` +
    `media-src 'self'; worker-src 'self'; manifest-src 'self'; ` +
    `frame-src ${frame.join(' ')}; connect-src ${connect.join(' ')}`
  );
}

export default defineConfig(({ mode }) => {
  const base = process.env.BASE_PATH ?? '/';
  const fileEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const processEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.startsWith('VITE_')),
  );
  const env: Record<string, string | undefined> = { ...fileEnv, ...processEnv };
  const csp = buildCsp(env);

  const cspPlugin = {
    name: 'mogaksil-csp',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`,
      );
    },
  };

  return {
    base,
    plugins: [
      cspPlugin,
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          name: '모각실 — 3D 우리 반 자습실',
          short_name: '모각실',
          description:
            '3D 교실에 앉아 타이머로 공부하고, 함께 있는 동료와 집중 시간을 조용히 쌓는 자습실',
          lang: 'ko',
          theme_color: '#606C38',
          background_color: '#E8DCC7',
          display: 'standalone',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
          // 관리자 페이지는 항상 최신 빌드로 열리도록 앱 셸 캐시에서 뺀다
          globIgnores: ['admin.html', 'assets/admin-*.js', 'assets/admin-*.css'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/\/admin\.html$/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          importScripts: ['notification-sw.js'],
          runtimeCaching: [
            {
              urlPattern: ({ url }) =>
                url.pathname.includes('/sounds/') && url.pathname.endsWith('.mp3'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'mogaksil-sounds',
                expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 60 },
              },
            },
          ],
        },
      }),
    ],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 650,
      rollupOptions: {
        input: {
          main: resolve(rootDir, 'index.html'),
          admin: resolve(rootDir, 'admin.html'),
        },
      },
    },
  };
});
