# 모각실 (MogakSil) — 3D 우리 반 자습실

3D 교실에 아바타로 앉아 타이머로 공부하고, 함께 있는 연습 친구와 집중 시간을 조용히 쌓는 웹 앱(PWA)입니다.
혼자 모드에서는 가입·계정·서버가 필요 없고, 모든 기록은 이 브라우저(`localStorage`)에만 저장됩니다. 실시간 방(Phase 2)과 교사 Google 로그인은 Firebase로 동작합니다. 운영 배포에서는 **관리자가 등록한 Google 계정의 교사만** 자습실 전체를 이용할 수 있고, 학생은 선생님이 공유한 **열려 있는 방 링크**로만 참여합니다.

- **배포 주소**: <https://wbmaker2.github.io/study-room-3d/>
- **저장소**: <https://github.com/WBmaker2/study-room-3d>
- 설계 문서: [`docs/design/study-room-3d.md`](docs/design/study-room-3d.md)
- 구현 계획: [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)
- v2 개선 구현 계획: [`docs/IMPROVEMENT_PLAN_V2.md`](docs/IMPROVEMENT_PLAN_V2.md)
- Firebase 실시간 방 계획·구현(Phase 2): [`docs/FIREBASE_BACKEND_PLAN.md`](docs/FIREBASE_BACKEND_PLAN.md)
- 교사 Google 로그인·관리자 페이지 계획·결과: [`docs/TEACHER_AUTH_PLAN.md`](docs/TEACHER_AUTH_PLAN.md)
- 백엔드 사용 비용 최적화: [`docs/BACKEND_COST_OPTIMIZATION.md`](docs/BACKEND_COST_OPTIMIZATION.md)
- 관리자 페이지(운영): <https://wbmaker2.github.io/study-room-3d/admin.html>
- 업데이트 내역: [`docs/UPDATELOG.md`](docs/UPDATELOG.md) (앱 안에서도 온보딩·설정 → **업데이트 내역**)

---


## v2에서 더해진 것 (2026-12-24)

- **시작이 더 빨라짐**: 온보딩에서 자리를 자동 배정하고 바로 시작. `자리 바꾸기`(4×6 대화상자·빈 책상 클릭·2D 카드 클릭)로 언제든 이동
- **오늘의 목표**: 한 줄 목표를 적으면 3D 칠판·2D 머리말·기록·발표 모드에 오늘 하루 표시(자정이 지나면 자동으로 새 날)
- **집중을 돕는 도구**: 완료 알림(기본 꺼짐, 켤 때만 권한 요청) · 화면 꺼짐 방지(Wake Lock) · 휴식 가이드 한 줄 · 완료 시 연습 친구 응원
- **단축키·명령 팔레트**: `Space` 시작/일시정지/계속, `R` 3D 시점 초기화, `Ctrl/⌘+K`·`?` 명령 팔레트
- **기록·성장 확장**: 주간 목표(기본 10블록)와 달성률·주간 연속, 최근 4주 히트맵, 꽃 이후 열매(50분마다 최대 3개), 완료 블록만큼 책상 위 책 더미, 주간·월간 리포트 PNG 저장
- **백업**: JSON 파일 내보내기/불러오기, 한 줄 기록 코드(`MGK1:`)로 백업·복원, 문제 신고용 진단 정보 복사(개인정보 없음)
- **화면 분위기**: 3D 교실 테마 3종(교실·도서관·노을), 실제 시각에 따른 아침·낮·저녁·밤 조명, 빗소리 선택 시 비 오는 창밖, 아바타 꾸미기 3종(기본·머리 묶음·헤드폰)
- **접근성**: 저조도(다크) 테마, 고대비 모드, 큰 글자, 키보드로 고르는 자리 대화상자
- **발표 모드**: 교실 프로젝터용 큰 타이머·오늘 목표·오늘/주간 요약·화분·연속 일수 화면(전체 화면)
- **성능**: 3D를 변화가 있을 때만 렌더(유휴 시 루프 정지), 평균 28ms·p95 45ms 기준 품질 자동 하향, 저사양 기기 추정 시 시작 DPR 낮춤
- **사운드**: 빗소리·도서관·모닥불 + 카페·백색소음·파도 6종(16초·40kbps, 합계 500KB 이하 유지), 미리듣기, 완료 시 배경음 자동 덕킹
- **운영**: PWA 설치 버튼(`beforeinstallprompt`), 업데이트 내역 접기(`<details>`), 알림 클릭 시 탭 포커스(`public/notification-sw.js`), Dependabot
- **실시간 방(Phase 2)**: Firebase 인증·Realtime Database·보안 규칙으로 방 만들기/코드 입장/`?room=CODE`, presence, 실제 참여자 좌석 반영, 반응 3종, 교사 화면(코드·QR·인원·오늘 함께한 집중·익명 보기·잠금·방 닫기), 오프라인 폴백, 자동 정리
- **교사 Google 로그인·관리자 페이지**: 관리자가 등록한 Google 계정의 교사만 전체 기능 이용. 미승인 교사는 "관리자에게 사용 권한을 요청하겠습니까?" 알림에서 요청 → 관리자 이메일·대기 목록 → 승인 시 자동 열림, 해제 시 즉시 잠금. 학생은 열려 있는 방 링크로만 참여

## 지금 할 수 있는 것 (Phase 1 + Phase 3 품질·접근성)

- **온보딩**: 닉네임(2~10자, 제어문자 제거, 반복·금칙어 차단), 아바타 색 8종, 램프 색 4종, `3D로 시작` / `2D로 시작`
- **좌석**: 빈 책상 클릭(3D 레이캐스트·2D 카드) 또는 `자동으로 앉기`
- **3D 교실**: 24개 책상(4행×6열), 창문·칠판·실제 시각을 가리키는 벽 시계, 내 책상의 이름표·램프·화분
  - 제한된 카메라: 좌우 ±40°, 상하 20~60°, 줌 1~2.2배, 시점 초기화, 드래그·휠·핀치·키보드(방향키/Home)·버튼
- **2D 보기**: 24개 자리를 카드 목록(`role="list"`)으로 표시. 3D와 같은 타이머·기록·설정을 모두 제공하고, 빈 자리를 눌러 앉을 수 있음
- **타이머**: 25분·50분 프리셋 + 5~90분 직접 입력, 짧은 휴식(기본 5분)·긴 휴식(기본 10분), 일시정지/계속/여기까지
  - 모든 시간은 `Date.now()`와 `endsAt` 기준이라 백그라운드에서도 정확
  - 수동 종료: 계획의 50% 이상이면 `완료 아님`으로 기록, 미만이면 기록하지 않음
  - 탭을 닫은 사이 끝난 집중은 다시 열 때 24시간 이내면 자동 복구(`공부를 마쳤어요`)
  - 탭 제목에 남은 시간 표시, 5분 전·1분 전·완료 시점만 `aria-live`로 안내
- **기록·성장**: 오늘의 집중(분·블록), 최근 7일 막대 그래프, 연속 일수(streak), 최근 세션, 화분 단계(25분당 1단계, 최대 5단계, 125분 이상 꽃 1송이)
- **연습 친구**: 6명이 실제 벽시계 기준 50분 주기(25분 집중 → 5분 휴식 → 20분 집중)로 상태·남은 시간을 순환. 이름은 `연습 친구 1~6`, 상단에 `지금 보이는 친구는 연습용이에요` 고정
- **사운드**: 완료 차임(Web Audio 오실레이터, 에셋 없음) + 배경음 6종(무음·빗소리·도서관·모닥불·카페·백색소음·파도). 기본 무음, 첫 선택 시 지연 로드, 유휴 시간에 백그라운드 캐시, 탭이 숨으면 자동 일시정지, 완료 시 덕킹
- **설정**: 타이머 길이, 배경음·볼륨, 모션 줄이기, 3D/2D 전환, 데이터 초기화(2차 확인), 기기 시간 안내, 업데이트 내역
- **PWA**: 앱 셸 precache + 사운드 런타임 캐시, 첫 방문 후 오프라인 동작, 새 버전 준비 시 `새로고침` 토스트
- **저사양 대응**: WebGL 미지원이면 Three.js를 불러오지 않고 2D로 시작, `webglcontextlost` 시 2D 자동 전환 + 사유 안내
  - 프레임이 60개 연속 평균 28ms를 넘으면 DPR을 0.25씩 2회 낮추고, 그래도 느리면 비모달 토스트로 `2D로 전환` 제안
- **접근성**: 키보드만으로 온보딩→입장→타이머 시작/정지, 네이티브 `<dialog>` 포커스 가둠·복원, 보이는 포커스 링, 44×44px 터치 영역, 색+아이콘+텍스트 병행, `prefers-reduced-motion`에서 펄스·애니메이션 해제, 200% 확대·320px 폭 대응. axe 자동 검사 위반 0건

## 실행

```bash
npm install
npm run dev            # 개발 서버 (http://localhost:5173)
npm run build          # 타입 검사 + 프로덕션 빌드 (dist/)
npm run preview        # 빌드 결과 미리보기 (http://127.0.0.1:4180)
```

요구 환경: Node.js 24+, npm 11+. 런타임 의존성은 `three`·`firebase`·`qrcode`이며, `firebase`와 `qrcode`는 교사 로그인·방 기능을 열 때만 동적 import로 불러옵니다. Firebase 설정이 없는 빌드는 기존처럼 로컬 모드로만 동작합니다(개발·테스트용).

## 테스트

```bash
npm run typecheck      # TypeScript 검사
npm run test           # Vitest 단위 테스트 (15개 파일, 162개)
npx playwright install chromium   # 최초 1회
npm run e2e            # Playwright E2E 20개 (빌드 + preview 자동 기동)
npm run size           # 전송 예산 검사 (dist/ 필요)

# Firebase 교사 로그인·관리자·방 검증 (에뮬레이터: Java 21+·firebase-tools 15.38.1 권장, 최신 도구는 Java 25+ 필요)
npm run dev:emulator   # .env.emulator 설정으로 개발 서버 (auth 9099·database 9000)
npm run test:rules     # RTDB 보안 규칙 테스트 83개 (에뮬레이터 자동 기동)
npm run e2e:rooms      # 교사 Google 로그인·관리자 승인·방 흐름 E2E 4개 (에뮬레이터)
```

- **단위 테스트**: 타이머 상태 기계·복구, 세션·streak·최근 7일, 주간 통계·주간 연속·4주 히트맵·월간 통계, 화분·열매·책, 닉네임, 저장 어댑터, 가상 친구 순환, 품질 거버너(p95·저사양), 백업·기록 코드, 컨트롤러 액션(자동 좌석·목표·알림·백업), 방 코드·presence 보간·일시정지·쓰기 서명·방 담당자 선택·실제 참여자/연습 친구 좌석 혼합, 관리자 이메일·이메일 키·허용 목록·승인 요청 메일 문구, 업데이트 내역 파서
- **E2E**: 3D 입장, 가짜 시계 25분 완료·기록·화분·새로고침 유지, 수동 종료 50% 기준, 2D 타이머·새로고침, WebGL 비활성 2D 자동 시작, 오프라인 재열기, 키보드 전용 흐름, 기록 모달 포커스 복원, 설정·데이터 초기화, 모션 줄이기, axe 접근성 검사 + 자동 좌석·자리 바꾸기, 오늘의 목표(칠판·발표 모드·지우기), 명령 팔레트·Space 단축키, 휴식 가이드, 주간 목표·히트맵·리포트 PNG 다운로드, 백업 파일·기록 코드·불러오기, 다크+고대비+큰 글자 axe, 알림 설정, 모바일 390px
- **에뮬레이터 E2E 4개**: ① 미승인 Google 로그인 → "관리자에게 사용 권한을 요청하겠습니까?" → 취소/요청 → 관리자 페이지 대기 목록 → 승인 → 교사 화면 자동 열림, ② 관리자만 관리자 페이지 이용·교사 등록/해제 즉시 반영·등록 해제 후 재로그인 시 요청 알림, ③ 관리자 교사 방 생성(코드·QR) → 학생 방 링크 입장·좌석 충돌 안내 → 상태·집중 시간 → 응원 말풍선·10초 제한 → 익명 번호 보기 → 잠금 후 학생 입장 차단 → 방 닫기, ④ 관리자 페이지에서 등록한 교사가 방 생성 → 학생 입장·자리 고정·퇴장 → 없는 방·잘못된 방 링크 차단. 로그인·관리자·거절 화면 axe 위반 0
- **규칙 테스트(에뮬레이터)**: 관리자만 교사 등록·승인 요청 전체 읽기, 교사는 자기 등록만 읽기, 미승인·익명의 방 생성 거부, 승인 취소 즉시 생성 거부, 방·인덱스 생성·좌석·presence(일시정지 포함)·잠금·반응·하트비트·호스트만 닫기 등 83개
- **예산**: 앱 셸 + 3D + 방·교사 로그인·관리자(지연 포함) gzip 합계 500KB 이하, 사운드 원본 합계 500KB 이하 (현재 각각 약 315KB·471KB)

## 폴더 구조

```text
study-room-3d/
├── index.html                 # 메인 앱 (CSP는 프로덕션 빌드에서만 주입됨)
├── admin.html                 # 관리자 페이지 (관리자만 로그인 가능, noindex)
├── database.rules.json        # Realtime Database 보안 규칙(교사 허용 목록·승인 요청 포함)
├── firebase.json              # Google·익명 인증, 에뮬레이터(auth 9099·database 9000)·규칙 설정
├── public/
│   ├── favicon.svg
│   ├── icons/                 # PWA 아이콘 192/512/maskable/apple-touch
│   ├── sounds/                # 배경음 6종 (16초 루프, 모노 40kbps, 합계 약 482KB)
│   └── notification-sw.js     # 알림 클릭 시 탭 포커스
├── scripts/
│   ├── gen_icons.py           # 아이콘 생성 (Pillow)
│   ├── gen_sounds.py          # 배경음 합성 (numpy + ffmpeg)
│   ├── check-budget.mjs       # gzip·사운드 용량 예산 검사
│   └── test-room-rules.mjs    # RTDB 보안 규칙 테스트 83개
├── src/
│   ├── main.ts                # 부트스트랩·입장 경로(교사 로그인/학생 방 링크/로컬)·화면 전환·PWA
│   ├── auth/                  # 관리자·이메일 키·승인 요청 메일(순수), Firebase 런타임·접근 감시
│   ├── admin/main.ts          # 관리자 페이지: Google 로그인·교사 등록/삭제·승인 대기 요청
│   ├── app/
│   │   ├── room.ts            # 실시간 방 매니저(입장·presence·반응·오프라인 폴백)
│   │   ├── storage.ts         # mogaksil:v1:* 저장 어댑터(메모리 폴백 포함)
│   │   ├── bootstrap.ts       # 복구·garden 재계산·세션 커밋
│   │   ├── store.ts           # 구독형 스토어
│   │   ├── controller.ts      # 프로필·타이머·설정·초기화 액션
│   │   ├── selectors.ts       # 좌석 점유자·연습 친구 계산
│   │   └── webgl.ts           # WebGL 가용성 선검사
│   ├── domain/                # 순수 함수 (DOM·three·저장소 없음)
│   │   ├── timer.ts  sessions.ts  garden.ts  nickname.ts  seats.ts  types.ts
│   ├── realtime/              # Firebase 방 서비스·presence·코드·타입·학생 방 링크 검증
│   ├── scene/                 # three.js (동적 import로만 로드)
│   │   ├── scene.ts  room.ts  avatars.ts  camera.ts  quality.ts
│   ├── audio/engine.ts        # 차임(오실레이터) + 배경음 루프
│   ├── data/                  # virtual-peers, profanity, update-log
│   ├── ui/                    # onboarding, classroom, hud, grid-view, stats,
│   │                          # settings, update-log, dialogs, toast, dom, icons
│   ├── styles/admin.css       # 관리자 페이지 전용 스타일
│   └── styles/main.css        # Organic 테마 토큰·로그인 게이트·반응형·모션 줄이기
├── tests/
│   ├── unit/                  # Vitest 15개 파일 162개 (access.test.ts 포함)
│   ├── e2e/                   # Playwright 20개 (로컬 모드: study-room·improvements)
│   └── rooms/                 # 에뮬레이터 E2E 4개 (교사 로그인·관리자·방, helpers.ts)
├── docs/                      # 설계·구현·v2·Firebase·교사 로그인 계획·업데이트 내역
└── .github/workflows/         # deploy.yml(Pages), ci.yml(타입·단위·E2E·규칙·예산)
```

### 설계 메모

- **세션이 원천 데이터**이고 `garden`은 캐시입니다. 부팅 시 세션에서 화분을 다시 계산해 어긋나면 덮어씁니다.
- **가상 친구 순환**: 설계 문서의 “50분 주기(25분 집중 → 5분 휴식 → …)”를 `25분 집중 → 5분 휴식 → 20분 집중`으로 확정했습니다(`src/data/virtual-peers.ts`의 상수로 조정 가능). 좌석 배정은 날짜+좌석 해시로 하루 동안 고정됩니다.
- **3D 분리**: 온보딩·2D 사용자는 Three.js 청크를 받지 않으며, `scene/scene.ts`만 `three`를 import합니다.
- **업데이트 내역**: `docs/UPDATELOG.md`를 Vite `?raw`로 읽어 파싱합니다(과거 날짜 → 최신 날짜 순). 문서를 고치고 다시 빌드하면 앱 안 모달에도 반영됩니다.

## 저장 데이터 (`localStorage`)

| 키 | 내용 |
| --- | --- |
| `mogaksil:v1:profile` | 닉네임, 아바타·램프 색, 좌석 id, 보기 방식 |
| `mogaksil:v1:settings` | 집중·휴식 길이, 배경음, 볼륨, 모션 줄이기 |
| `mogaksil:v1:sessions` | 세션 기록(최대 500개, 오래된 것부터 정리) |
| `mogaksil:v1:active` | 진행 중이거나 일시정지된 타이머 |
| `mogaksil:v1:garden` | 총 집중 분·완료 블록 수(세션에서 재계산되는 캐시) |

- 저장소를 쓸 수 없거나 쓰기에 실패하면 메모리 저장으로 폴백하고 한 번 안내합니다.
- 로컬 빌드와 혼자 모드는 실명·이메일·위치·학교명을 받지 않으며, Firebase 설정이 없는 빌드는 첫 로드 이후 외부 네트워크 요청이 없습니다.
- Firebase가 설정된 운영 배포에서는 교사 Google 로그인 시 이메일·Google 계정 UID·표시 이름을 Firebase Authentication이 처리하고, 허용 목록(`/teachers`)·승인 요청(`/accessRequests`)에 교사 이메일·요청 시각이 Realtime Database에 저장됩니다. 교사 전체 목록은 관리자만 읽고, 교사 본인은 자기 등록 여부만 읽습니다.
- 실시간 방에 참여하면 교사는 Google UID, 학생은 익명 UID로 방 코드 해시·닉네임·아바타·좌석·상태·남은 시간이 Firebase Realtime Database에 저장됩니다. 10분 넘게 접속이 없거나 24시간이 지난 방은 자동 삭제됩니다.
- 승인 요청 이메일은 FormSubmit을 거쳐 관리자 이메일로 발송되며, 공부 기록은 계속 이 브라우저(`localStorage`)에만 저장됩니다.

## 자산 생성

```bash
python3 scripts/gen_icons.py    # public/icons/*.png (Pillow)
python3 scripts/gen_sounds.py   # public/sounds/*.mp3 (numpy + ffmpeg)
```

배경음은 외부 음원이 아니라 위 스크립트가 합성한 16초 루프 6곡(모노 44.1kHz, 40kbps, 합계 약 482KB)입니다. 루프 이음매가 없도록 FFT 순환 필터와 modulo 이벤트로 만들었습니다. 빗소리·도서관·모닥불·카페·백색소음·파도.

## 배포 (GitHub Pages)

- 운영 배포: <https://wbmaker2.github.io/study-room-3d/> (GitHub Actions `Deploy to GitHub Pages`가 `main` 푸시마다 테스트 → 빌드 → 예산 검사 → 배포)
- 변경 사항을 `main`에 푸시하면 `.github/workflows/deploy.yml`이 `BASE_PATH=/<저장소명>/`으로 빌드해 Pages에 배포합니다.
- 로컬에서 하위 경로 빌드를 확인하려면:

```bash
BASE_PATH=/study-room-3d/ npm run build && npm run preview
```

프로덕션 빌드에서만 엄격한 CSP(`default-src 'self'` …)가 `index.html`에 주입됩니다.

## 실시간 방 (Phase 2 — Firebase, 구현됨)

설계 문서 §3.2·§4.6의 **실시간 방**(방 코드·QR, presence, 좌석 동기화, 사전 정의 반응 3종, 교사 모드, 방 자동 만료)을 **Firebase 익명 인증 + Realtime Database + 보안 규칙**으로 구현했습니다. Cloud Functions 없이 무료 Spark 요금제에서도 동작하며, 10분 무접속·24시간 경과 방 정리는 접속 중인 클라이언트가 `roomIndex`를 보고 정리합니다.

- 방 만들기(방 이름 2~30자) / 6자리 코드 입장(O·0·I·1 제외) / `?room=CODE` 링크로 자동 입장 / QR
- presence: 닉네임·아바타·좌석·상태(집중/휴식/자리 비움)·남은 시간·오늘 집중 분. 실제 참여자 좌석에는 연습 친구가 줄어들고, 0명이면 다시 6명
- 좌석은 RTDB 트랜잭션으로 선점(이미 찬 자리면 빈 자리로 안내), 방에 있는 동안 자리 바꾸기 제한
- 반응 3종(집중 시작·휴식·응원): 1인 10초 1회, 3초 말풍선, 누적 없음
- 교사(방장) 화면: 코드·QR 크게 보기, 참여 인원, 오늘 함께한 집중 합계, 익명 번호 보기(이 기기에서만), 방 잠금, 방 닫기(2차 확인)
- 오프라인 폴백: 연결이 끊기면 실제 참여자를 숨기고 혼자 모드로 계속, 복귀 시 재입장. 방이 닫히면 혼자 모드로 전환
- 방 만들기·교사 화면은 관리자가 등록한 교사(Google 로그인)만 쓸 수 있고, 학생은 익명으로 참여합니다. 24명 정원, 방 코드 원문 대신 SHA-256 해시를 DB 키로 사용
- **서버 사용 최적화**: 타이머 중 클릭·입력으로 presence를 다시 쓰지 않고 실제 상태 변화·5분 보정에만 씁니다. 방마다 담당자 한 명만 4분마다 활동 시각을 갱신·1분마다 반응을 정리하고, 입장 시 좌석 목록만 읽어 빈 자리·정원을 확인합니다. 만료 방 정리는 교사 화면에서만 10분마다 합니다(상세: [`docs/BACKEND_COST_OPTIMIZATION.md`](docs/BACKEND_COST_OPTIMIZATION.md))
- 운영 Firebase 프로젝트: `mogaksil-study-room` (RTDB asia-southeast1, Google·익명 인증·교사 허용 목록 규칙 배포됨). GitHub Pages 배포 빌드는 저장소 Variables의 `VITE_FIREBASE_*` 값으로 방·교사 로그인 기능을 켜며, 값이 없는 빌드는 기존처럼 로컬 모드로만 동작합니다.

- 상세 계획·구조: [`docs/FIREBASE_BACKEND_PLAN.md`](docs/FIREBASE_BACKEND_PLAN.md)
- 관련 파일: `src/realtime/*`, `src/app/room.ts`, `src/ui/room-dialogs.ts`, `src/ui/host-dialog.ts`, `database.rules.json`, `firebase.json`, `scripts/test-room-rules.mjs`, `tests/rooms/rooms.spec.ts`

## 교사 Google 로그인·관리자 페이지 (2026-12-24)

운영 배포에서는 **관리자가 등록한 Google 계정의 교사만** 모각실 전체 기능을 이용할 수 있습니다. 자세한 계획·규칙·검증 결과는 [`docs/TEACHER_AUTH_PLAN.md`](docs/TEACHER_AUTH_PLAN.md)에 있습니다.

- **관리자**: Realtime Database의 `/admins/{emailKey}: true`로 등록한 Google 계정. 규칙을 배포하기 전에 Firebase 콘솔에서 먼저 등록해야 하며(점은 쉼표로 바꾼 키), 앱에서는 읽거나 바꿀 수 없습니다. 화면 구분용 SHA-256 값은 `src/auth/access.ts`에 있습니다. 관리자 페이지 <https://wbmaker2.github.io/study-room-3d/admin.html>
- **관리자 페이지**에서 할 수 있는 일
  - 교사 Google 이메일 직접 등록·삭제(2단계 확인). 삭제하면 그 교사 화면은 즉시 잠기고 로그아웃됩니다.
  - 미승인 교사의 `승인 대기 요청` 확인 → `승인`(교사 등록) 또는 `요청 삭제`(거절)
  - 관리자 계정이 아닌 Google 계정은 관리자 페이지에 들어올 수 없습니다.
- **교사 로그인 게이트**: 메인 주소로 들어오면 Google 계정으로 로그인합니다. 승인된 교사·관리자는 바로 자습실로 들어가고, 설정에서 로그인한 계정 확인·로그아웃(관리자는 관리자 페이지 링크)을 할 수 있습니다.
- **미승인 교사 흐름**
  1. Google 계정으로 로그인하면 **"관리자에게 사용 권한을 요청하겠습니까?"** 알림이 자동으로 뜹니다.
  2. `요청`을 누르면 관리자에게 **"교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다."** 문구가 담긴 이메일을 보내고, 관리자 페이지 `승인 대기 요청`에 남깁니다.
  3. "승인을 기다리고 있어요" 화면에서 기다리면 관리자가 승인하는 순간 자습실 화면이 **자동으로 열립니다**. 거절·삭제되면 다시 요청할 수 있습니다.
  - 이메일은 무료 FormSubmit AJAX로 발송합니다. 주소는 저장소 비밀 값 `VITE_ACCESS_REQUEST_ENDPOINT`(`https://formsubmit.co/ajax/<FormSubmit 별칭>`)로 넣고, 비어 있으면 메일 없이 대기 목록에만 남습니다. **관리자 메일함으로 온 첫 확인(Activate Form) 메일의 링크를 한 번 누르면** 이후 요청 메일이 계속 배달됩니다. 확인 전에도 요청은 관리자 페이지 대기 목록에 바로 표시됩니다.
- **학생 참여**: 선생님이 공유한 `?room=CODE` 링크로 들어오면 교사 로그인 없이 학생 모드로 참여합니다. 지금 열려 있는 방이 아니거나 잠긴 방이면 안내 화면에서 막히며, 학생 모드에서는 방 만들기 버튼이 보이지 않습니다.
- **Firebase 설정**: 운영 프로젝트 `mogaksil-study-room`에 Google 로그인·익명 로그인 공급자를 켜고, 승인 도메인에 `wbmaker2.github.io`·`localhost`·`127.0.0.1`을 등록했으며, 교사 허용 목록·승인 요청·방 생성 권한을 담은 보안 규칙을 배포했습니다.
