# 모각실 (MogakSil) 구현 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-23 |
| 기준 문서 | [`design/study-room-3d.md`](./design/study-room-3d.md) v0.1 |
| 범위 | Phase 0 스캐폴드 ~ Phase 3 배포 (Phase 2는 선택적 실시간 확장) |
| 실행 환경 | Vite · TypeScript · Three.js · Vitest · Playwright · Node.js 24 / npm 11 |
| 예상 공수 | 5~6.5인일 (버퍼 20% 포함 6~8일) |
| 산출물 | 오프라인 동작 정적 PWA, 단위·E2E 테스트, README, 배포 URL |

---

## 1. 계획 요약

설계 문서의 기능을 한 번에 만들지 않고, **검증 가능한 4개 게이트**로 나눠 진행한다.

| 게이트 | 대응 Phase | 완료 시점 | 확인할 수 있는 것 |
| --- | --- | --- | --- |
| G0. 교실 프로토타입 | Phase 0 (0.5일) | P0 완료 | 24개 책상·아바타 1개·제한 카메라가 도는 3D 씬 |
| G1. 오프라인 MVP | Phase 1 (2~3일) | P1 완료 | 가입 없이 시작 → 타이머 완료 → 기록·화분·연습 친구 → 새로고침·오프라인 유지 |
| G2. 선택적 실시간 | Phase 2 (2일) | P2 완료 | 2대 기기에서 방 코드 입장·좌석 동기화·교사 모드·반응 |
| G3. 릴리스 | Phase 3 (0.5~1일) | P3 완료 | 품질 자동 하향, 접근성 90+, 모바일 30fps, GitHub Pages 배포 |

핵심 진행 순서:

1. **순수 도메인 함수를 먼저 만든다.** 타이머·세션·화분·닉네임은 DOM/Three.js 없이 Vitest로 검증 가능해야 한다.
2. **Phase 1은 서버 없이 100% 동작해야 한다.** 네트워크 요청 0건, Phase 2는 어댑터 교체로만 얹는다.
3. **3D는 지연 로드한다.** 온보딩·2D 사용자는 Three.js를 받지 않는다. 첫 로드 500KB(gzip) 예산을 지킨다.
4. **각 Phase 종료 시** `npm run typecheck`, `npm run test`, `npm run build`, E2E, `docs/UPDATELOG.md` 기록을 남긴다.
5. **G1을 통과하기 전에는 Phase 2를 시작하지 않는다.** 범위 확장을 막는 장치다.

---

## 2. 현재 상태와 전제

### 2.1 현재 상태

| 항목 | 상태 |
| --- | --- |
| 애플리케이션 코드 | 없음. 시작 전 스캐폴드부터 만든다 |
| 문서 | `docs/design/study-room-3d.md`(설계), `docs/UPDATELOG.md`(업데이트 내역) |
| Git 저장소 | 아님 (`.git` 없음). Phase 3 배포 전에 저장소 초기화 필요 |
| 도구 | Node.js v24.24.0, npm 11.21.3 확인 |
| 디자인 시안 | 없음. 설계 문서 §5 ASCII 와이어프레임과 §8 접근성을 기준으로 한다 |

### 2.2 전제

- 설계 문서 §3의 체크박스는 **MVP 범위**를 뜻하며, 구현된 기능은 아직 없다.
- UI 문구는 한국어. 외부 폰트·CDN·분석·광고를 쓰지 않고 시스템 폰트 스택을 사용한다.
- 최신 Chrome/Edge/Safari/Firefox와 iOS Safari·Android Chrome을 지원 대상으로 한다.
- `localStorage`를 쓸 수 없는 환경(프라이빗 모드·용량 초과)에서는 메모리 저장으로 폴백하고 한 번만 안내한다.
- Phase 1은 정적 호스팅(GitHub Pages)에서 동작해야 하므로 서버 라우팅·환경 변수 없이 빌드된다.
- Phase 2는 Firebase 설정(`VITE_FIREBASE_*`)이 있을 때만 동적 모듈로 로드되며, 없으면 Phase 1 앱과 완전히 동일하다.
- 웹 앱 브라우저 점검은 프로젝트 규칙에 따라 ego-browser(ego lite)로 수행하고, 자동 회귀는 Playwright로 구성한다. 헤드리스 브라우저를 실행했다면 `browser.close()`와 잔여 프로세스 정리를 확인한다.

---

## 3. 핵심 설계 결정

| ID | 결정 | 이유 | 구현 영향 |
| --- | --- | --- | --- |
| D1 | 3D 씬은 온보딩 완료 후 `import('./scene/scene')` 동적 로드 | 첫 화면 페인트·2D 사용자·저사양 기기에서 Three.js 미전송 | 2D 시작 시 Three.js 네트워크 요청 0건 |
| D2 | 상태는 의존성 없는 커스텀 스토어 + 순수 도메인 함수, 모든 시간 함수는 `now: number` 주입 | 테스트 재현성, 백그라운드 지연 보정 | 도메인 모듈 top-level에서 `Date.now()`·DOM·`localStorage` 접근 금지 |
| D3 | 저장은 `app/storage.ts` 어댑터로만 접근, 키는 `mogaksil:v1:*` 고정 | 손상 JSON·프라이빗 모드 방어 | 읽기 실패 시 기본값, 스키마 불일치 값은 버림 |
| D4 | **세션이 원천 데이터**, `:garden`은 캐시. 부팅 시 세션에서 화분을 재계산해 캐시와 다르면 덮어쓴다 | 두 저장값 불일치 방지, 수동 복구 단순화 | `sessions` 추가 시 같은 트랜잭션에서 garden 갱신 |
| D5 | 화분 단계 = `clamp(floor(totalFocusMin / 25), 0, 5)`, 5단계 이상 꽃 1송이. `totalFocusMin`은 완료+미완료 종료 세션의 `focusMin` 합(설계 §4.4) | 설계 §4.4·단위 테스트(24=0, 25=1, 125=5+꽃)와 일치 | 설계 §3.1 "완료 블록당 1단계"와 충돌하지 않도록 완료 블록 수는 `blocksCompleted`로 따로 표시 |
| D6 | 닉네임은 정규화(제어문자 제거→trim) 후 코드 포인트 2~10자, 같은 문자 4회 연속·기호만으로 구성·금칙어 거부 | 설계 §3.1·§7.6·§9.1 반영 | 모든 렌더는 `textContent`만 사용 |
| D7 | 가상 친구는 50분 주기 상수(0~24 집중 25분 → 25~29 휴식 5분 → 30~49 집중 20분), 친구별 고정 오프셋, 벽시계 절대 시각 기반 | 설계 §4.3 "50분 주기(25+5+…)"의 미정 구간을 확정 | 상수 하나로 조정 가능, `virtual-peers.test.ts`로 경계 검증 |
| D8 | 카메라는 자체 경량 궤도 컨트롤(포인터 드래그·휠·핀치 + ±/리셋 버튼) | OrbitControls 번들 절약, 제약(좌우 ±40°, 상하 20~60°, 줌 1~2.2배)을 정확히 강제 | reduced-motion이면 이징 없이 즉시 적용 |
| D9 | 외부 모델·텍스처 없이 기본 도형 인스턴싱, 그림자 맵 끄기(그림자 평면), 이름표·상태 배지는 DOM 오버레이 | 저사양·접근성(실제 텍스트)·번들 절약 | draw call 예산 ≈ 12 이하, 텍스트는 스크린리더 노출 |
| D10 | 3D 진입 전 WebGL 가용성 선검사. 미지원이면 Three.js import 없이 2D로 시작하고 이유 표시. 실행 중 `webglcontextlost`도 2D 자동 전환 | 저사양·구형 기기 안전 | `viewMode`를 저장하고 온보딩/설정에서 다시 3D 시도 가능 |
| D11 | 배경음은 `<audio preload="none">` 첫 선택 시 로드, 앱 셸 유휴 시간에 백그라운드 워밍. 완료 차임은 Web Audio 오실레이터 | 첫 로드 예산 보호 + 오프라인 재생 | 사운드는 서비스 워커 런타임 CacheFirst |
| D12 | PWA는 `vite-plugin-pwa`(generateSW). 앱 셸은 precache, `/sounds/`는 런타임 캐시 | 오프라인 100% + 첫 로드 최소화 | 새 버전 준비 시 비모달 토스트로 알림 |
| D13 | '업데이트 내역'은 `docs/UPDATELOG.md`를 Vite `?raw`로 가져와 파싱해 `<dialog>` 모달로 표시. 처음 작성일부터 현재까지 시간순(과거→최신) | 전역 규칙 + 문서 단일 소스 | 온보딩(랜딩) 하단에 버튼 배치, 설정에도 링크 |
| D14 | 화면의 주 다음 단계 버튼 1개에 `btn-pulse`(금빛 링) 적용, `prefers-reduced-motion`에서 해제 | 전역 UI 규칙 | 온보딩 시작, 집중 시작, 휴식 시작, 기록 보기, 방 만들기/입장 |
| D15 | Phase 2는 `RoomBackend`/`PresenceAdapter` 인터페이스 뒤로 격리하고 동적 import. 실시간 백엔드는 **Firebase**(익명 인증·App Check·Realtime Database·Cloud Functions)를 쓴다. presence에 `todayFocusMin`을 추가해 교사 화면의 학급 합계를 계산(개인 순위 비노출) | Phase 1 번들·동작에 영향 0, 교사 요구사항 충족 | Firebase SDK(모듈형)·QR(`qrcode`) 모두 동적 import. 설정 없으면 로컬 모드 |
| D16 | 방장은 방을 만든 브라우저의 익명 인증 UID(`meta.hostUid`). 잠금은 RTDB 규칙으로 호스트만, 방 생성·닫기·만료 정리는 Cloud Functions(Admin SDK)만 수행. 좌석은 RTDB 트랜잭션으로 선점 | 설계 §4.6·§6.3을 Firebase로 대체(상세: `FIREBASE_BACKEND_PLAN.md`) | Admin 자격 증명은 클라이언트에 두지 않는다. App Check·UID별 생성 제한·예산 알림 |

---

## 4. 파일 구조와 모듈 규칙

```text
study-room-3d/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── playwright.config.ts
├── .env.example                    # Phase 2 환경 변수 이름만 (값 없음)
├── public/
│   ├── icons/                      # 192/512/maskable/apple-touch/favicon
│   └── sounds/                     # rain.mp3, library.mp3, fire.mp3
├── scripts/
│   └── check-budget.mjs            # 빌드 산출물 gzip 예산 검사
├── src/
│   ├── main.ts
│   ├── app/
│   │   ├── store.ts                # 전역 상태 + 구독
│   │   ├── storage.ts              # 버전 키 저장 어댑터 (신규)
│   │   └── bootstrap.ts            # 복구·활성 타이머 점검·garden 재계산
│   ├── domain/
│   │   ├── types.ts
│   │   ├── timer.ts
│   │   ├── sessions.ts
│   │   ├── garden.ts
│   │   └── nickname.ts             # 닉네임 검증 (신규)
│   ├── scene/
│   │   ├── scene.ts                # Three.js 수명주기 (신규, 동적 import 진입점)
│   │   ├── room.ts
│   │   ├── avatars.ts
│   │   ├── camera.ts
│   │   └── quality.ts              # 순수 품질 거버너
│   ├── audio/engine.ts
│   ├── ui/
│   │   ├── onboarding.ts
│   │   ├── hud.ts                  # 3D/2D 공용 타이머 바
│   │   ├── grid-view.ts
│   │   ├── stats.ts
│   │   ├── settings.ts
│   │   ├── dialogs.ts              # 모달·포커스 복원 공통 (신규)
│   │   └── update-log.ts           # 업데이트 내역 모달 (신규)
│   ├── data/
│   │   ├── virtual-peers.ts
│   │   └── profanity.ts            # 소규모 금칙어 목록 (신규)
│   ├── realtime/
│   │   ├── presence.ts             # PresenceAdapter + Local 어댑터
│   │   ├── rooms.ts
│   │   ├── supabase-adapter.ts     # 동적 import 전용 (신규)
│   │   └── qr.ts                   # qrcode 동적 import 래퍼 (신규)
│   └── styles/main.css
├── tests/
│   ├── unit/
│   │   ├── timer.test.ts
│   │   ├── sessions.test.ts
│   │   ├── garden.test.ts
│   │   ├── nickname.test.ts
│   │   ├── storage.test.ts
│   │   ├── bootstrap.test.ts
│   │   ├── virtual-peers.test.ts
│   │   └── quality.test.ts
│   └── e2e/study-room.spec.ts
└── docs/
    ├── design/study-room-3d.md
    ├── IMPLEMENTATION_PLAN.md
    └── UPDATELOG.md
```

### 4.1 의존 규칙

- `domain/*`는 다른 도메인과 `types.ts`만 import한다. DOM·Three.js·`localStorage`·`Date.now()` 직접 호출 금지(인자로 받는다).
- `ui/*`, `scene/*`, `audio/*`는 도메인 순수 함수와 `store.ts`만 사용한다. UI끼리 직접 import하지 않고 `main.ts`/`store.ts` 콜백으로 연결한다.
- `scene/scene.ts`만 `three`를 import한다. 나머지 코드에서 `three`를 import하면 예산 검사 스크립트가 실패시킨다.
- `quality.ts`는 Three.js를 import하지 않는 순수 모듈이어야 한다(Vitest 대상).
- `realtime/supabase-adapter.ts`와 `data/update-log` 파서 외에 런타임 외부 요청은 없다.

### 4.2 스크립트 (`package.json`)

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "e2e": "playwright test",
    "size": "node scripts/check-budget.mjs"
  }
}
```

- 런타임 의존성: `three`. Phase 2에서 `firebase`(모듈형: app·auth·database·functions·app-check)와 `qrcode` 추가(둘 다 동적 import).
- 개발 의존성: `vite`, `typescript`, `vite-plugin-pwa`, `vitest`, `@playwright/test`, `@axe-core/playwright`.
- Vite `base`는 `process.env.BASE_PATH ?? '/'`로 두어 로컬(`/`)과 GitHub Pages(`/<repo>/`) 모두 빌드 가능하게 한다.

---

## 5. 데이터·도메인 상세

### 5.1 저장 키와 방어적 로딩

| 키 | 타입 | 기본값 | 검증 |
| --- | --- | --- | --- |
| `mogaksil:v1:profile` | `Profile` | 없음(온보딩 필요) | 닉네임 재검증, 색 `#rrggbb`, `seatId`는 `r0c0`~`r3c5` 또는 null, `viewMode` 2종 |
| `mogaksil:v1:settings` | `TimerSettings` | `focusMin 25, breakMin 5, longBreakMin 10, soundId "none", volume 0.6, reducedMotion false` | 범위 클램프(5~90, 1~30 등) |
| `mogaksil:v1:sessions` | `Session[]` | `[]` | 배열·필드 타입 검사, `endedAt` 오름차순 정렬, id 중복 제거, 최대 500개(오래된 것부터 삭제) |
| `mogaksil:v1:active` | `ActiveTimer \| null` | `null` | 상태 4종·숫자 필드 검사, 24시간 초과 데이터는 폐기 |
| `mogaksil:v1:garden` | `Garden` | `{ totalFocusMin: 0, blocksCompleted: 0 }` | 부팅 시 세션에서 재계산한 값으로 교정 |

- `storage.ts`는 `readJson(key, validate, fallback)`, `writeJson(key, value)`, `remove(key)`를 제공한다. `JSON.parse` 실패·검증 실패 시 기본값을 반환하고 해당 키를 정리한다.
- `localStorage.setItem`이 예외(QuotaExceeded·SecurityError)를 던지면 메모리 저장으로 전환하고 상단에 "이 브라우저에서는 기록이 임시로만 유지돼요"를 한 번 표시한다.
- 저장은 상태 변경 시 해당 키만 동기 기록한다(수십 KB 수준이라 디바운스 불필요).

### 5.2 타이머 상태 기계 (`domain/timer.ts`)

상태: `idle | focusing | paused | break | breakPaused`.

| 함수 | 동작 |
| --- | --- |
| `startFocus(now, plannedMin)` | `focusing`, `endsAt = now + plannedMin*60_000`, `firstStartedAt = now` |
| `startBreak(now, breakMin)` | `break`, `endsAt = now + breakMin*60_000`, 같은 `firstStartedAt` 유지, 세션 미생성 |
| `pause(t, now)` | `focusing`/`break`만 허용. `accumulatedMs += max(0, now - startedAt)`, `remainingMs = max(0, endsAt - now)`, `endsAt = null`, 상태 `paused`/`breakPaused` |
| `resume(t, now)` | `paused`/`breakPaused`만 허용. `startedAt = now`, `endsAt = now + remainingMs`, `remainingMs = null` |
| `remainingMs(t, now)` | `endsAt != null ? max(0, endsAt - now) : (remainingMs ?? 0)` (UI 250ms 틱용) |
| `finishIfDue(t, now)` | `focusing`이고 `now >= endsAt`일 때만 세션 반환. `focusMin = floor((accumulatedMs + (endsAt - startedAt))/60_000)`, `completed: true`, `endedAt = endsAt`, `date = localDate(endsAt)` |
| `endManually(t, now)` | 경과 = `accumulatedMs + (focusing ? now - startedAt : 0)`. 계획의 50% 이상(`elapsed >= plannedMin*30_000`)이면 `completed: false, focusMin: floor(elapsed/60_000)` 세션, 미만이면 세션 없음 |
| `breakFinishedIfDue(t, now)` | `break`이고 `now >= endsAt`이면 `true`(세션 없이 active만 비움) |

- 완료·수동 종료 처리는 스토어에서 **`active`를 먼저 비우고 세션을 append**하는 순서로 한 번만 수행한다. 완료 판정은 250ms 틱과 `visibilitychange`에서 모두 호출되므로 멱등이어야 한다(id 중복 시 append 무시).
- UI 표시: `mm:ss`(90분은 `90:00`), 문서 제목은 실행 중에만 `(24:37) 모각실`.
- 부팅 복구(`bootstrap.ts`):
  1. `active.state === 'focusing'`이고 `now >= endsAt`이면: `now - endsAt <= 24h`일 때만 `finishIfDue` 결과를 세션으로 저장하고 active 제거, "공부를 마쳤어요" 안내 카드 표시. 24시간 초과면 세션 없이 폐기.
  2. `active.state === 'break'`이고 종료 시각이 지났으면 안내 없이 active 제거.
  3. 그 외(`focusing` 진행 중, `paused`, `breakPaused`, 진행 중 `break`)는 타이머를 그대로 복원한다.

### 5.3 세션·통계·연속 일수 (`domain/sessions.ts`)

- `localDate(ts)`: 기기 로컬 연·월·일로 `YYYY-MM-DD` 생성. **`toISOString()` 금지**(UTC 기준이라 자정 경계가 어긋남).
- `appendSession(list, session)`: id 중복이면 기존 목록 반환, 아니면 추가 후 `endedAt` 오름차순 정렬, 500개 초과 시 앞에서부터 제거.
- `summarizeDay(sessions, date)`: `{ focusMin, blocks }` — `focusMin`은 해당 날짜 모든 세션의 `focusMin` 합, `blocks`는 `completed: true` 개수.
- `last7Days(sessions, today)`: 오늘 포함 최근 7개 로컬 날짜를 빠짐없이 반환(기록 없는 날은 0). 막대 그래프와 스크린리더용 텍스트("화요일 25분")에 함께 사용.
- `calcStreak(sessions, now)`: 완료 세션이 1개 이상 있는 날짜 집합을 기준으로 오늘부터(or 오늘 없으면 어제부터) 연속된 날 수를 센다. 반환 `{ days, includesToday, label }` — 오늘 없고 어제까지 이어졌으면 `어제까지 N일`, 오늘 있으면 `N일 연속`, 둘 다 없으면 0일.
- `recomputeGarden(sessions)`: `totalFocusMin = Σ focusMin`(완료+미완료 종료 포함), `blocksCompleted = 완료 세션 수`. `domain/garden.ts`의 `plantStage(totalFocusMin)`은 `clamp(floor(total / 25), 0, 5)`와 `hasFlower = total >= 125`.

### 5.4 닉네임 검증 (`domain/nickname.ts`)

1. 제어문자(`U+0000–001F`, `U+007F–009F`) 제거.
2. 앞뒤 공백 제거(trim).
3. 코드 포인트 길이 2~10 검사.
4. 같은 문자 4회 이상 연속 반복 거부(예: `ㅋㅋㅋㅋ`, `!!!!`), 문자·숫자가 하나도 없으면 거부.
5. 소문자 정규화 후 소규모 금칙어 목록(`data/profanity.ts`) 부분 일치 거부.
6. 결과: `{ ok: true, value } | { ok: false, reason }` — 사유별 한국어 문구를 UI가 표시한다.

### 5.5 가상 친구 (`data/virtual-peers.ts`)

- 상수: `CYCLE_MIN = 50`, `FOCUS_A = 25`, `BREAK = 5`, `FOCUS_B = 20`. 친구별 오프셋 `[0, 8, 17, 25, 33, 42]`분(고정).
- `peerStateAt(offsetMin, now)`: `pos = ((floor(now/60000) + offsetMin) % 50)`.
  - `0 ≤ pos < 25`: 집중, 남은 초 = `(25 - pos)*60 - (now % 60000)/1000`
  - `25 ≤ pos < 30`: 휴식, 남은 초 = `(30 - pos)*60 - …`
  - `30 ≤ pos < 50`: 집중, 남은 초 = `(50 - pos)*60 - …`
- 친구 이름은 항상 `연습 친구 1`~`연습 친구 6`(별도 이름 없음). 상단에 `지금 보이는 친구는 연습용이에요` 안내 고정.
- 좌석 배정: 내 좌석을 제외한 빈 좌석을 `(날짜 문자열 + 좌석 id)` 해시 순으로 정렬해 앞의 6곳. 하루 중 좌석이 바뀌지 않는다.
- Phase 2에서 실제 참여자가 있으면 실제 참여자 좌석을 제외한 빈 좌석에 최대 6명 배치(실제 참여자가 0명이면 6명 그대로).

### 5.6 품질 거버너 (`scene/quality.ts`, 순수)

```ts
createQualityGovernor({ dpr = Math.min(devicePixelRatio, 1.5), minDpr = 1.0, step = 0.25,
                        thresholdMs = 28, sampleSize = 60, maxDowngrades = 2 })
// recordFrame(frameMs, now) => { dpr, changed, suggest2d }
```

- 최초 120프레임은 워밍업으로 무시하고, 탭이 숨겨진 동안의 샘플은 `resetSample()`으로 버린다.
- `sampleSize`개 연속 프레임 평균이 28ms를 넘으면 DPR을 0.25 내린다(1.0 미만 금지). 이미 1.0이거나 2회 하향 후에도 느리면 `suggest2d = true` → "2D 보기로 전환할까요?" 안내(수락 시 2D, 거절 시 5분간 다시 묻지 않음).

---

## 6. 단계별 구현 계획

### Phase 0 — 스캐폴드 + 3D 교실 프로토타입 (0.5일)

| 작업 | 파일 | 내용 |
| --- | --- | --- |
| P0-1 프로젝트 초기화 | `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts`, `src/styles/main.css` | Vite + TS strict(`noUncheckedIndexedAccess`), `#app` 루트, 디자인 토큰(색·간격·포커스 링·`btn-pulse` 키프레임과 reduced-motion 해제), 빈 `main()` |
| P0-2 교실 씬 | `scene/scene.ts`, `room.ts`, `camera.ts` | 14×10m 바닥·벽 3면, 창문, 칠판(CanvasTexture 텍스트), 벽 시계, 4×6 책상 인스턴스, 아바타 1개, 카메라 제약·리셋 |

**완료 기준(G0)**: `npm run dev`에서 24개 책상과 아바타 1개가 보이고, 드래그 회전(좌우 ±40°), 상하 20~60°, 줌 1~2.2배, 시점 초기화가 동작한다. 데스크톱에서 60fps에 근접한다. `npm run build` 성공.

### Phase 1 — 오프라인 MVP (2~3일)

| 작업 | 파일 | 내용 |
| --- | --- | --- |
| P1-1 도메인 기초 | `domain/types.ts`, `timer.ts`, `sessions.ts`, `garden.ts`, `nickname.ts`, `data/profanity.ts` | §5의 순수 함수 구현. `tests/unit/timer·sessions·garden·nickname.test.ts` 동시 작성 |
| P1-2 저장·복구 | `app/storage.ts`, `store.ts`, `bootstrap.ts` | 버전 키 읽기/쓰기, 손상 폴백, 스토어 구독, 24시간 복구 규칙, garden 재계산. `storage·bootstrap.test.ts` |
| P1-3 온보딩·셸 | `ui/onboarding.ts`, `ui/update-log.ts`, `ui/dialogs.ts` | 닉네임·아바타 색 8종·램프 색 4종·좌석(빈 자리 클릭 또는 자동 배정), `[3D로 시작]`·`[2D로 시작]`, `btn-pulse`, 하단 `업데이트 내역` 버튼→`<dialog>` 모달(시간순), "실명·학교명은 넣지 않아요" 문구 |
| P1-4 3D 교실 통합 | `scene/avatars.ts`, `scene/room.ts`, `scene/scene.ts` | 아바타 24개(인스턴싱), 내 책상 이름표·램프·화분, 좌석 클릭(`instanceId` 레이캐스트), 연습 친구 배치·`연습 친구` 배지, 상태 아이콘+텍스트 배지(DOM 오버레이), reduced-motion 시 둥실거림·성장 애니메이션 끔 |
| P1-5 타이머 HUD | `ui/hud.ts`, `audio/engine.ts`(차임 부분), `store.ts` | 25/50분 프리셋·5~90분 사용자 설정, 5/10분 휴식, 시작/일시정지/계속/여기까지, 완료 카드("25분 집중 완료! 5분 쉴까요?" + `[휴식 시작]` `[바로 기록 보기]`), 수동 종료 확인 모달(50% 기준 안내), 문서 제목 갱신, 250ms 틱 + `visibilitychange` |
| P1-6 2D 보기 | `ui/grid-view.ts` | 4×6 좌석 카드(`role="list"`, 카드별 상태 텍스트), 빈 자리 클릭 입장, 타이머 바는 `hud.ts` 재사용, `[3D로 보기]` 전환(WebGL 미지원이면 비활성+사유) |
| P1-7 기록·성장·설정 | `ui/stats.ts`, `ui/settings.ts`, `domain/garden.ts` | 오늘의 집중(분·블록), 최근 7일 막대 그래프(값 텍스트 병행), streak, 최근 세션 목록, 화분 단계·꽃 렌더, 기본 타이머 길이·사운드·모션 줄이기·3D/2D 전환·데이터 2차 확인 초기화·시간 변경 안내 |
| P1-8 연습 친구 | `data/virtual-peers.ts` | §5.5 순환·좌석 배정. `virtual-peers.test.ts` |
| P1-9 사운드 | `audio/engine.ts`, `public/sounds/*` | 완료 차임(오실레이터 2음, 짧게), 빗소리·도서관·모닥불 루프(20~30초, 96kbps 이하 모노 MP3, 합계 500KB 이하), 첫 선택 시 로드, 볼륨 저장, 탭 숨김 시 일시정지·복귀 시 재개 |
| P1-10 PWA | `vite.config.ts`(PWA 옵션), `public/icons/*` | manifest(이름·테마색·아이콘 192/512/maskable), 앱 셸 precache, `/sounds/` 런타임 CacheFirst, 유휴 시간 워밍, 새 버전 토스트 |
| P1-11 E2E·접근성 1차 | `tests/e2e/study-room.spec.ts`, `playwright.config.ts` | 설계 §9.2 시나리오 작성, 키보드 Tab/Enter 경로, 포커스 가시성, `aria-live` 마일스톤(5분 전·1분 전·완료) |

**완료 기준(G1)**
- 새로고침·오프라인에서 프로필·기록·화분·설정이 유지되고 Phase 1 기능이 모두 동작한다.
- 25분(가짜 시계) 완료 시 완료 카드·세션 1건·화분 1단계가 반영되고 중복 기록이 없다.
- `npm run test`, `npm run e2e` 통과, 초기 전송량(gzip) 500KB 이하(`npm run size`).
- Phase 1 코드에서 네트워크 요청 0건(개발 서버 HMR 제외).

### Phase 2 — 선택적 실시간 (Firebase, 3.5~4.5일)

> 상세 설계는 [`FIREBASE_BACKEND_PLAN.md`](./FIREBASE_BACKEND_PLAN.md)에 있다. 2026-12-23 결정으로 Supabase 대신 Firebase(익명 인증·App Check·Realtime Database·Cloud Functions)를 사용한다.

| 작업 | 파일 | 내용 |
| --- | --- | --- |
| P2-1 Firebase 기반·규칙·함수 | `firebase.json`, `database.rules.json`, `functions/src/index.ts`, `tests/rules/*` | Anonymous Auth, RTDB(`asia-southeast1`), App Check, `createRoom`·`closeRoom`·`cleanupRooms` 함수, RTDB Security Rules와 에뮬레이터 테스트 |
| P2-2 어댑터 | `realtime/presence.ts`, `firebase-adapter.ts`, `firebase-app.ts` | `RoomBackend`/`PresenceAdapter` 인터페이스, Local 어댑터(연습 친구), Firebase 어댑터 동적 import(`VITE_FIREBASE_*` 없으면 코드 미로드) |
| P2-3 방 만들기/참여 | `realtime/rooms.ts`, `ui/onboarding.ts` 확장 | `createRoom` 호출, 방 이름 2~30자, 6자리 코드 입장(대문자 정규화), `?room=CODE`, 정원 24명, 잠긴 방 입장 차단 |
| P2-4 교사(방장) 모드 | `ui/room-host.ts`, `realtime/qr.ts` | 호스트 UID 확인, 코드·QR 크게 보기(`qrcode` 동적 import), 참여 인원, 학급 전체 집중 시간 합계, 익명 번호 보기(로컬 매핑, 기본 꺼짐), 방 잠금, 방 닫기(2차 확인) |
| P2-5 반응 | `realtime/firebase-adapter.ts`, `scene/avatars.ts`, `ui/grid-view.ts` | `집중 시작` `휴식` `응원` 3종만, 1인 10초 1회 제한, RTDB push 수신 시 3초 말풍선, 누적·저장 없음, 함수가 30초 뒤 정리 |
| P2-6 상태 동기화·자리 비움 | `realtime/firebase-adapter.ts`, `store.ts` | `focusing/break/away`·`remainingSec` 전송(상태 변경 시 + 집중 중 15초마다), 수신 측 카운트다운 보간, `seats/{seatId}` 트랜잭션 선점 + `onDisconnect` 자동 해제, 60초 무입력·탭 숨김 시 `away` |
| P2-7 오프라인 폴백·만료 | `realtime/*`, `bootstrap.ts` | 연결 끊김 시 Local 어댑터 자동 전환 + 배너 "연결이 끊겨 혼자 모드로 계속해요", 하트비트 `lastSeenAt`, `cleanupRooms`가 10분 무접속·24시간 경과 방 정리 |
| P2-8 보안·수동 점검 | `docs/`, CSP | App Check 모니터→강제, CSP에 Firebase 출처 추가, 규칙 테스트·에뮬레이터 E2E, 2대 기기 입장·새로고침·탭 종료·좌석 충돌·잠금·닫기 확인 |

**완료 기준(G2)**: 2대 이상 기기에서 같은 방 코드로 입장해 좌석·상태·남은 시간이 동기화되고, 잠금·익명 보기·방 닫기·반응 제한이 동작한다. 네트워크를 끊으면 로컬 모드로 계속 공부할 수 있다. Phase 1 회귀 테스트 전부 통과.

### Phase 3 — 품질·접근성·배포 (0.5~1일)

| 작업 | 파일 | 내용 |
| --- | --- | --- |
| P3-1 자동 품질 하향 | `scene/quality.ts`, `scene/scene.ts`, `tests/unit/quality.test.ts` | §5.6 거버너 연결, DPR 하향, "2D 보기로 전환할까요?" 안내, `webglcontextlost` 처리 검증 |
| P3-2 접근성·성능 최종 점검 | `styles/main.css`, `ui/*` | axe 검사 0 위반, Lighthouse 접근성 90+, 200% 확대에서 타이머·버튼 잘림 없음, 44×44px 터치 영역, 모바일 실기기 30fps·메모리 확인 |
| P3-3 배포 | `.github/workflows/deploy.yml`, `README.md`, `vite.config.ts` | GitHub 저장소 초기화, Actions로 빌드→Pages 배포, `BASE_PATH` 설정, PWA scope 확인, README(실행·구조·테스트·배포 URL) |
| P3-4 릴리스 | `docs/UPDATELOG.md` | 전체 회귀(`typecheck`·`test`·`e2e`·`build`·`size`), 배포 URL 확인 및 보고 |

**완료 기준(G3)**: 배포 URL에서 설치·오프라인·3D/2D·타이머가 동작하고, Lighthouse 접근성 90+, 모바일 평균 30fps 이상, 모든 테스트 통과.

---

## 7. 3D 씬 구현 명세

### 7.1 좌표·좌석

- 좌석 id `r{0..3}c{0..5}`: 행 0이 칠판(앞), 열 0이 학생 시점 왼쪽. 2D 격자도 같은 순서(행 0이 맨 위, 열 0이 맨 왼쪽)로 그린다.
- 책상 간격 가로 1.7m·세로 1.6m, 책상 1.0×0.55m. 교실 바닥 14×10m.
- 앞벽(z = −5)에 칠판, 왼쪽 벽에 창문 2개, 오른쪽 벽에 벽 시계(로컬 시각, 분 단위 갱신, 장식용 `aria-hidden`).

### 7.2 렌더링 예산

- 지오메트리·머티리얼 공유: 책상 상판·다리·의자·그림자 원·아바타 몸통·머리 인스턴스 메시로 묶어 **draw call 12개 이하**.
- 그림자 맵 사용 안 함(`renderer.shadowMap.enabled = false`), 책상 아래 반투명 원형 평면으로 대체.
- 렌더러: `antialias: dpr >= 1.5 ? false : true` 수준으로 제한, `powerPreference: 'low-power'`, 시작 DPR `min(devicePixelRatio, 1.5)`.
- `renderer.setAnimationLoop`은 탭이 보일 때만 돌리고 `visibilitychange`로 중지·재개한다.
- 재질은 `MeshLambertMaterial` 또는 `MeshBasicMaterial` 위주, 조명은 `HemisphereLight` 1개(+방향광 1개, 그림자 없음).
- 외부 이미지·모델·텍스처 없음. 칠판 문구는 `CanvasTexture`로 그린다.

### 7.3 카메라 (`scene/camera.ts`)

- 기본 시점: 교실 뒤쪽 상단에서 칠판 방향(약 35° 내려다봄), 거리 11m.
- 회전: 좌우(방위각) 기본에서 ±40°, 상하(앙각) 20°~60°. 줌 1.0~2.2배(거리 11~5m).
- 입력: 포인터 드래그(1손가락), 휠/핀치 줌, 키보드 접근용 `+`/`−`/`초기화` 버튼(44×44px, `aria-label`).
- `prefers-reduced-motion` 또는 설정의 모션 줄이기: 관성·이징 없이 즉시 반영, 시점 초기화도 애니메이션 없이 즉시.
- WebGL 생성 실패·`webglcontextlost`: 렌더러/지오메트리 정리 후 `viewMode = '2d'` 저장, 2D 화면 상단에 사유 문구 표시("이 기기에서는 3D 보기를 지원하지 않아 2D 보기로 보여드려요").

### 7.4 내 책상과 다른 책상

- 내 책상: 이름표(닉네임 텍스트), 램프(램프 색 발광 재질), 화분(단계 1~5 잎, 5단계 이상 꽃 1송이). 화분 성장은 완료 시 1회만 짧게 애니메이션(모션 줄이기면 즉시 표시).
- 다른 책상: 아바타 실루엣 + 상태 배지(아이콘+텍스트: `집중 중`/`휴식 중`/`자리 비움`), 연습 친구는 `연습 친구` 배지 병행. DOM 오버레이라 스크린리더에도 읽힌다.
- 빈 자리 클릭(레이캐스트) 시 좌석 선택. Phase 2에서 점유된 자리는 클릭 불가.

---

## 8. 화면·상태별 동작

| 화면 | 진입 | 주요 요소 | 다음 단계(pulse) |
| --- | --- | --- | --- |
| 온보딩(랜딩) | 프로필 없음 또는 설정에서 초기화 | 닉네임 입력(실시간 검증 문구), 색 선택 8·4, `[3D로 시작]` `[2D로 시작]`, 개인정보 안내, `업데이트 내역` 버튼 | `[3D로 시작]` |
| 좌석 선택 | 3D/2D 시작 직후, 좌석 미정 | 빈 자리 클릭 또는 `자동으로 앉기`, 이미 앉은 자리(Phase 2)는 비활성 | `[자동으로 앉기]` |
| 교실(3D) | 프로필·좌석 있음, `viewMode='3d'` | 상단 요약(오늘의 집중·참여 인원), 하단 HUD(남은 시간·시작/일시정지/계속·여기까지·2D 전환·사운드·화분·streak), 설정 | 집중 시작 전 `[집중 시작]` |
| 2D 보기 | WebGL 미지원 또는 사용자 전환 | 4×6 좌석 카드 목록, 상단 HUD와 동일 타이머 바 | 집중 시작 전 `[집중 시작]` |
| 완료 카드 | 집중 완료 | "25분 집중 완료! 5분 쉴까요?", `[휴식 시작]` `[바로 기록 보기]` | `[휴식 시작]` |
| 휴식 완료 | 휴식 종료 | 인라인 카드 "휴식 완료! 다시 집중해 볼까요?" | `[집중 시작]` |
| 수동 종료 확인 | `여기까지` | 경과 시간과 기록 여부 안내(50% 이상: 기록 후 종료 / 미만: 기록 안 됨), `[계속 공부]` `[종료]` | `[계속 공부]` |
| 기록·성장 | 상단 요약/기록 버튼 | 오늘의 집중(분·블록), streak, 화분, 최근 7일 막대 그래프(값 텍스트), 최근 세션 | 닫기 `[교실로]` |
| 설정 | 톱니 버튼 | 기본 집중/휴식 길이, 사운드·볼륨, 모션 줄이기, 3D/2D 전환, 데이터 초기화(2차 확인), 기기 시간 변경 안내, 업데이트 내역 | `[저장]` |
| 업데이트 내역 | 온보딩·설정 버튼 | `docs/UPDATELOG.md` 날짜별 기록(과거→최신), 닫기 버튼, Esc 닫힘 | 닫기 |

- 모든 모달은 네이티브 `<dialog>.showModal()`을 사용해 포커스 가둠·Esc·포커스 복원을 기본 제공받는다. 커스텀 모달이 필요하면 `dialogs.ts`에서 동일 동작을 구현한다.
- 타이머 상태 안내는 `aria-live="polite"` 영역에 **5분 전·1분 전·완료 시점**에만 기록한다(계획 시간이 5분 이하면 1분 전·완료만).
- 2D 카드/목록은 `role="list"`와 항목별 텍스트("연습 친구 1, 휴식 중, 00:42 남음")를 제공한다.
- 접근성: 모든 버튼·입력 44×44px 이상, 뚜렷한 `:focus-visible` 링, 색+아이콘+텍스트 병행, 200% 확대에서 HUD가 줄바꿈으로 대응(`flex-wrap` + 세로 스크롤).
- CSS 토큰: 조용한 교실 분위기의 차분한 중성 배경 + 차분한 초록/파랑 포인트, 금빛 `btn-pulse`는 `prefers-reduced-motion: reduce`와 `[data-reduced-motion="true"]`에서 애니메이션 제거.

---

## 9. 사운드·PWA·배포 상세

### 9.1 사운드 (`audio/engine.ts`)

- 차임: `AudioContext`를 첫 사용자 제스처에서 생성/재개. 완료 시 `OscillatorNode` 2음(예: 880Hz→1175Hz, 0.15s 간격, 총 0.5초 이내) + `GainNode` 엔벨로프. 실패해도 기능에는 영향 없음.
- 배경음: `{ rain, library, fire }` 3종, 20~30초 루프, 모노 96kbps 이하 MP3(아이폰 Safari 호환 우선), 합계 500KB 이하. `HTMLAudioElement`에 `loop`, `preload="none"`, 선택 시 `src` 대입 후 재생.
- 음원은 CC0 또는 자체 합성으로 준비하고 출처를 README에 적는다.
- 볼륨 슬라이더(0~1)는 즉시 반영·저장, 기본 사운드는 `none`. 탭 숨김 시 `pause()`, 복귀 시 사용자가 켜 둔 상태면 재개.
- 앱 셸 로드 후 `requestIdleCallback`(미지원 시 `setTimeout` 3초)에 사운드 3개를 백그라운드 요청해 서비스 워커 런타임 캐시에 채운다.

### 9.2 PWA (`vite-plugin-pwa`)

- `registerType: 'autoUpdate'` + `virtual:pwa-register`의 `onNeedRefresh`에서 "새 버전이 준비됐어요 · [새로고침]" 토스트.
- precache: `index.html`, 빌드 JS/CSS, 아이콘. 사운드는 `runtimeCaching` CacheFirst(`/sounds/`). Phase 1 앱 셸은 완전 오프라인 동작.
- manifest: `name: 모각실 — 3D 우리 반 자습실`, `short_name: 모각실`, `display: standalone`, `start_url`/`scope`는 Vite `base` 기준.
- CSP(프로덕션, `index.html` 메타): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self'; worker-src 'self'; manifest-src 'self'; connect-src 'self` (+ Phase 2 활성 시 Firebase 출처만 추가: 익명 인증·RTDB·Functions·App Check reCAPTCHA — 목록은 `FIREBASE_BACKEND_PLAN.md` §6.1).

### 9.3 배포

- Phase 3에서 GitHub 저장소 생성 후 Pages Actions 워크플로(`npm ci → npm run build → upload-pages-artifact → deploy-pages`)로 배포한다.
- `BASE_PATH=/<저장소명>/`를 빌드 시 주입하고, PWA scope/precache 경로가 하위 경로에서 동작하는지 오프라인 재현으로 확인한다.
- 배포 완료 보고 시 전체 배포 URL을 함께 안내한다.

---

## 10. Phase 2 실시간 상세 (Firebase)

> 2026-12-23 결정: 실시간 백엔드는 Supabase 대신 **Firebase**를 사용한다. 스키마·보안 규칙·함수·CSP·비용·단계 계획은 [`FIREBASE_BACKEND_PLAN.md`](./FIREBASE_BACKEND_PLAN.md)에 정리했다.

### 10.1 구성

- **Anonymous Auth**: 로그인 없이 익명 UID를 받는다. 계정·실명·이메일과 연결하지 않으며, 방장은 `meta.hostUid === uid`로 구분한다.
- **App Check**(reCAPTCHA): RTDB·호출형 함수 요청이 우리 앱에서 왔는지 확인한다. 모니터 모드로 시작해 검증 후 강제한다.
- **Realtime Database (`asia-southeast1`)**: `rooms/{CODE}/meta`(name, hostUid, locked, createdAt, lastSeenAt), `presence/{uid}`, `seats/{seatId}`, `reactions/{pushId}`. 시간은 `ServerValue.TIMESTAMP`, 접속 해제는 `onDisconnect().remove()`로 자동 정리한다.
- **Cloud Functions (`asia-southeast1`)**: 호출형 `createRoom`(이름 검증·6자리 코드 발급·UID별 생성 제한)과 `closeRoom`(호스트 확인 후 방 전체 삭제), 예약형 `cleanupRooms`(1분 주기로 10분 무접속·24시간 경과 방, 고아 좌석, 30초 지난 반응 정리).
- **보안 규칙**: `database.rules.json`에서 본인 presence/좌석만 쓰기, 잠긴 방 새 presence 거절, 반응 3종·본인 uid·현재 시각 검증. 방 생성·삭제는 규칙으로 막고 함수(Admin SDK)만 수행한다.

### 10.2 Presence·좌석·반응

- presence payload: 설계 §4.6 예시 + `todayFocusMin`(로컬 세션 합계, 완료 시 갱신) + `updatedAt`. 상태 전이 시 즉시, 집중 중에는 15초마다 `remainingSec`을 갱신하고 수신 측은 로컬에서 보간한다.
- 좌석은 `seats/{seatId}` 트랜잭션으로 선점한다. 동시에 같은 자리를 고르면 한 명만 성공하고 뒤에 온 사람에게 "다른 자리를 골라 주세요"를 띄운 뒤 좌석 선택으로 되돌린다(설계의 presence 충돌 검사보다 강한 보장).
- 정원 24명·잠금은 입장 시점에 확인한다. 잠긴 방은 새 입장만 막고 기존 참여자는 유지한다.
- 반응은 `focus`·`break`·`cheer` 3종만, 1인 10초 1회(로컬 타임스탬프), 3초 말풍선만 표시하며 누적하지 않는다.
- 자리 비움은 60초 무입력 또는 `document.hidden`. 탭을 닫으면 `onDisconnect`가 presence와 좌석을 지운다.
- 교사 화면: 참여 인원 = presence 수, 학급 전체 집중 시간 = `todayFocusMin` 합(기기 신고 값 기반의 참고용 합계), 익명 보기는 기기 로컬 매핑. 개인별 순위·정렬은 표시하지 않는다.
- QR: `qrcode` 패키지를 방장 화면에서만 동적 import해 `${location.origin}${location.pathname}?room=CODE`를 표시한다. `?room=`은 입장 코드 입력칸을 미리 채운다.
- 오프라인 폴백: `navigator.onLine` 또는 RTDB 연결 상태가 끊기면 Local 어댑터로 전환하고 배너를 띄운다. 진행 중 타이머는 중단하지 않고, 복귀 시 방이 남아 있으면 재입장한다.

---

## 11. 테스트 계획

### 11.1 단위 테스트 (Vitest)

| 파일 | 케이스 |
| --- | --- |
| `timer.test.ts` | 시작→종료 시각 계산, 일시정지→재개 남은 시간 보존, 여러 번 일시정지 누적, 백그라운드 지연 후 완료 시 `endedAt === endsAt`, 5분/90분 경계, 수동 종료 50% 포함/미만, 중복 완료 방지, 휴식은 세션 미생성·breakPaused |
| `sessions.test.ts` | 날짜별 합계·블록 수, 로컬 자정 경계, 최근 7일 빈 날 0 채우기, streak(오늘 포함·어제까지·끊김·없음), 500개 초과 정리, id 중복 무시 |
| `garden.test.ts` | 0/24→0단계, 25→1단계, 124→4단계, 125→5단계+꽃, 음수 방어, `blocksCompleted`와 총 집중 분 분리 |
| `nickname.test.ts` | 1자·11자 거부, 앞뒤 공백 제거, 제어문자 제거, 같은 문자 4회 연속 거부, 기호만 거부, 금칙어 거부, 한글·영문·숫자 통과 |
| `storage.test.ts` | 손상 JSON 폴백, 스키마 불일치 키 폐기, setItem 예외 시 메모리 폴백 |
| `bootstrap.test.ts` | 지난 `focusing`(≤24h)을 완료 세션 1건으로 복구, >24h 폐기, 진행 중·paused 복원, 지난 break 제거, garden 재계산 일치 |
| `virtual-peers.test.ts` | 25/30/50분 경계 상태, 남은 초 감소, 내 좌석 제외 6곳 배정, 날짜별 고정 |
| `quality.test.ts` | 120프레임 워밍업 무시, 60프레임 평균 >28ms 시 DPR −0.25, 하한 1.0, 2회 후 suggest2d, 빠른 프레임 무변화, `resetSample` |

### 11.2 E2E (Playwright)

| 시나리오 | 방법 |
| --- | --- |
| 온보딩→3D 입장 | 닉네임 입력, 색 선택, `[3D로 시작]`, 캔버스·내 이름표 확인 |
| 25분 완료 | `page.clock.install()` 후 `fastForward('25:00')`, 완료 카드·`aria-live`·세션 기록·화분 1단계 확인 |
| 새로고침 유지 | 위 완료 후 `reload()`해 기록·프로필 유지 확인 |
| 2D 전환 | 2D 보기에서 타이머 시작·일시정지·기록 확인 |
| WebGL 미지원 | `getContext('webgl2'/'webgl')`가 null을 반환하도록 init script 주입 → 자동 2D + 사유 문구 |
| 오프라인 | 서비스 워커 준비 후 `context.setOffline(true)` → 새로고침해 Phase 1 화면 동작 |
| 키보드 전용 | Tab/Enter만으로 온보딩→타이머 시작→일시정지, 포커스 가시성 확인 |
| 모션 줄이기 | `emulateMedia({ reducedMotion: 'reduce' })`에서 애니메이션 클래스·`btn-pulse` 미적용 |
| 접근성 자동 검사 | 주요 화면에서 `@axe-core/playwright` 위반 0건 |

- `playwright.config.ts`는 `webServer: npm run preview`(빌드 후)와 chromium 프로젝트 1개로 시작한다. 테스트 종료 시 브라우저·프로세스가 남지 않게 한다.
- 가짜 시계와 `requestAnimationFrame`·서비스 워커가 충돌하지 않도록 clock은 타이머 완료 시나리오에만 적용한다.

### 11.3 수동 점검

- 중급 안드로이드폰: 3D 30fps 이상, 발열·메모리 증가 추세 없음, 배터리/탭 복귀 시 타이머 정확.
- 2대 기기: 방 생성·QR 입장·좌석 충돌·잠금·익명 보기·방 닫기·탭 종료·오프라인 폴백.
- 24명 presence(또는 시뮬레이션 클라이언트): 프레임 저하 없음.
- `<img onerror>`·`<script>`가 섞인 닉네임이 텍스트로만 표시됨.
- 200% 확대·320px 폭에서 HUD와 주요 버튼이 잘리지 않음.
- 브라우저 점검은 ego-browser로 수행하고, 헤드리스 도구 사용 후 잔여 프로세스를 정리한다.

### 11.4 검증 명령

```bash
npm run typecheck && npm run test && npm run build && npm run size && npm run e2e
```

---

## 12. 위험과 대응

| 위험 | 영향 | 대응 |
| --- | --- | --- |
| Three.js로 첫 로드 500KB(gzip) 초과 | 4G 3초 목표 실패 | D1 동적 로드, `size` 스크립트 CI 차단, 사운드·QR·Firebase 동적 import |
| iOS Safari 오디오 제약·백그라운드 탭 | 차임/배경음 미재생, 타이머 지연 | 제스처 시 AudioContext 생성, MP3 사용, 타이머는 항상 timestamp 계산 |
| `localStorage` 불가·용량 초과 | 기록 유실 | 메모리 폴백 + 안내, 키별 최소 저장, 세션 500개 제한 |
| DPR이 이미 1.0인 기기 | 품질 하향 무의미 | 하향 불가 시 즉시 2D 전환 제안, 거절 시 5분간 재질문 안 함 |
| WebGL 컨텍스트 손실 | 3D 화면 멈춤 | `webglcontextlost`에서 2D 자동 전환 + 사유 표시, 자원 정리 |
| 기기 시간 변경 | 날짜·연속 일수 오류 | 로컬 자정 기준 명시 + 설정 화면 안내, 서버 시간 미사용 |
| Phase 2 좌석 동시 선택 | 같은 자리 2명 표시 | RTDB `seats/{seatId}` 트랜잭션 선점(1명만 성공) + 뒤 참여자 재선택 안내 |
| Firebase 악용(방 생성 스팸) | 비용·데이터 증가 | App Check, `createRoom` UID별 10분 3회 제한, `cleanupRooms` 10분/24시간 정리, Blaze 예산 알림·사용량 모니터링 |
| GitHub Pages 하위 경로 | PWA scope·자산 404 | `BASE_PATH` 주입 빌드, 하위 경로에서 오프라인·설치 재현 확인 |
| 가상 친구 규칙 모호함 | 구현 불일치 | D7로 50분 주기 확정, 상수·테스트로 문서화 |

---

## 13. 완료 정의(DoD)와 일정

### 13.1 공통 DoD

- [ ] `npm run typecheck`, `npm run test`, `npm run build` 통과
- [ ] 새 기능에 단위 테스트 또는 E2E 시나리오 존재
- [ ] `docs/UPDATELOG.md` 오늘 날짜 섹션에 변경 기록 추가
- [ ] 접근성 체크리스트(키보드·포커스·텍스트 대체·reduced-motion) 확인
- [ ] 외부 네트워크 요청 추가 없음(Phase 2 활성 시 제외)
- [ ] `btn-pulse`가 그 화면의 주 다음 단계 버튼에 적용됨

### 13.2 일정

| Phase | 작업 | 예상 |
| --- | --- | --- |
| 0 | 스캐폴드, 3D 교실 프로토타입 | 0.5일 |
| 1 | 도메인·저장·온보딩·3D 통합·HUD·2D·기록·연습 친구·사운드·PWA·E2E | 2~3일 |
| 2 | Firebase 규칙·함수·어댑터·방·교사 모드·반응·폴백·보안 점검 | 3.5~4.5일 |
| 3 | 품질 자동 하향·접근성/성능 최종·배포 | 0.5~1일 |
| 합계 | | 6.5~9일 (버퍼 포함 7.5~10.5일) |

---

## 14. 문서·업데이트 내역 운영

- 구현 중 변경 사항은 매 작업 종료 전에 `docs/UPDATELOG.md`의 오늘 날짜 섹션에 쉬운 말로 추가한다. `CHANGELOG.md`는 생기기 전까지 만들지 않는다.
- 온보딩(랜딩) 화면 하단의 `업데이트 내역` 버튼은 `docs/UPDATELOG.md`를 `?raw`로 읽어 파싱한 모달을 띄운다. 파싱 규칙: `## YYYY-MM-DD`를 날짜 제목으로, `- ` 항목을 목록으로, 과거 날짜부터 최신 날짜 순으로 표시. 마크다운 원문을 HTML로 주입하지 않고 텍스트 노드로만 렌더한다.
- 구현 문서(이 계획서)와 설계 문서가 달라지면 설계 문서를 먼저 갱신하고 이 계획서의 해당 절을 함께 고친다.
- 업데이트 내역에는 보안 정보(키 저장 위치·방식)를 적지 않는다.

---

## 15. 범위 밖

- 자유 채팅·댓글·음성·화상, 실명 기반 랭킹, 성적·과목 관리, 카메라 감시, 계정·로그인·친구 목록
- Phase 2.5 이후: 신고·차단·강퇴, 월간 요약 이미지, 주간 목표·주제 태그·추가 사운드 (설계 §11). 좌석 선점은 Phase 2에서 RTDB 트랜잭션으로 앞당김

---

## 16. 구현 현황 (2026-12-23)

| 구분 | 상태 | 비고 |
| --- | --- | --- |
| Phase 0 스캐폴드·3D 프로토타입 | 완료 | Vite 8 + TypeScript 7 + Three.js, 24책상 교실·아바타·제한 카메라 |
| Phase 1 오프라인 MVP | 완료 | 온보딩, 3D/2D, 타이머·복구, 기록·성장, 연습 친구, 사운드, PWA |
| Phase 2 실시간 확장 | 완료(1차) | Firebase 익명 인증·RTDB 규칙 기반으로 구현(Cloud Functions·App Check는 Phase 2.1 강화). 이후 교사 Google 로그인·관리자 페이지·허용 목록·승인 요청을 추가([`TEACHER_AUTH_PLAN.md`](./TEACHER_AUTH_PLAN.md)): 규칙 테스트 83개·에뮬레이터 E2E 4개 통과, 운영 프로젝트 `mogaksil-study-room`에 배포. 실시간 방 서버 비용 최적화([`BACKEND_COST_OPTIMIZATION.md`](./BACKEND_COST_OPTIMIZATION.md)) 적용 |
| Phase 3 품질·접근성 | 완료 | 품질 거버너, axe 위반 0, 320px·200% 확대 대응, 키보드 흐름 검증 |
| Phase 3 배포 | 완료 | GitHub 저장소 생성·푸시·GitHub Actions Pages 배포 |

### 16.1 계획과 달라진 점

- **2D 전환 제안은 모달이 아니라 비모달 토스트**로 띄운다. 집중 중 타이머를 가로막지 않기 위해서다(§11.4의 "안내" 요구는 유지).
- **가상 친구 순환 방향**은 `25분 집중 → 5분 휴식 → 20분 집중`으로 확정했다(D7).
- **품질 자동 하향**은 Phase 3까지 미루지 않고 씬 모듈에 함께 구현했다.
- **Phase 2 백엔드는 Supabase 대신 Firebase**로 구현했다(2026-12-24). 익명 인증·Realtime Database·RTDB 보안 규칙으로 무료 Spark에서 동작하게 했고(방 생성·좌석 선점·presence·반응·교사 화면·자동 정리), Cloud Functions·App Check는 Phase 2.1 강화로 남겼다. 상세: [`FIREBASE_BACKEND_PLAN.md`](./FIREBASE_BACKEND_PLAN.md).
- **배포**는 GitHub Pages(`https://wbmaker2.github.io/study-room-3d/`)에서 동작하며, 하위 경로 빌드에서 PWA 매니페스트 링크가 중복되지 않도록 정적 링크를 제거했다.
- **미리보기 포트**는 다른 프로젝트와 겹치지 않도록 `4180`을 쓴다(`npm run preview`, Playwright `baseURL`).
- `scene/scene.ts` 외의 `scene/*.ts`도 `three`를 import한다(동적 import 경계는 `scene/scene.ts` 하나).

### 16.2 추가된 파일

`src/app/controller.ts`, `src/app/selectors.ts`, `src/app/webgl.ts`, `src/domain/seats.ts`, `src/ui/classroom.ts`, `src/ui/toast.ts`, `src/ui/dom.ts`, `src/ui/icons.ts`, `scripts/gen_icons.py`, `scripts/gen_sounds.py`, `scripts/check-budget.mjs`, `tests/e2e/study-room.spec.ts`, `playwright.config.ts`, `.github/workflows/deploy.yml`, `README.md`, `.gitignore`

### 16.3 검증 결과

| 항목 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm run test` | 9개 파일 91개 통과 |
| `npm run e2e` | 11개 통과 (3D 입장, 25분 완료, 수동 종료, 2D, WebGL 미지원, 오프라인, 키보드, 기록 모달, 설정·초기화, 모션 줄이기, axe) |
| axe 자동 검사 | 온보딩·2D 교실·기록 모달·설정 모달·업데이트 내역 모달 위반 0 |
| `npm run size` | gzip 합계 약 183KB(예산 500KB), 사운드 470KB(예산 500KB) |
| 수동 점검(ego-browser) | 3D/2D 전환, 카메라 회전·줌·리셋, 책상 클릭 좌석 이동, 타이머 복구, 오프라인 재열기, 모바일 390px·320px 레이아웃 |
