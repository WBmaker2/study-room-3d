# 모각실 개선·발전 구현 계획 v2

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-24 |
| 기준 문서 | [`design/study-room-3d.md`](./design/study-room-3d.md), [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md), [`FIREBASE_BACKEND_PLAN.md`](./FIREBASE_BACKEND_PLAN.md) |
| 범위 | 2026-12-23 개선방향·발전방향 제안의 코드 반영 가능 항목 전체 + Phase 2 Firebase 실시간 방 1차 |
| 산출물 | 업그레이드된 정적 PWA, Firebase 방 어댑터·규칙·UI, 테스트, 갱신된 문서·배포 |
| 예상 공수 | 4~5일 (에뮬레이터 검증·접근성 재검사 포함) |

---

## 1. 범위와 원칙

2026-12-23 제안(단기 개선 ①~⑥ + 중기 발전방향)을 아래 세 덩어리로 나눠 구현한다.

| 덩어리 | 내용 | 이번 처리 |
| --- | --- | --- |
| A. 핵심 루프·기록·성장 | 자동 좌석·목표·알림·단축키·주간 목표·히트맵·성장 확장·백업·리포트·발표 모드 | 전부 구현 |
| B. 3D·접근성·콘텐츠·운영 | on-demand 렌더·품질·시간대/날씨·테마·아바타·소품·다크/고대비/글자 크기·사운드 확장·업데이트 내역·설치·진단·CI | 전부 구현 |
| C. Phase 2 Firebase 실시간 방 | 방 코드·QR·presence·좌석 트랜잭션·반응 3종·교사 모드·오프라인 폴백·자동 정리 | 무료 Spark 호환 RTDB 규칙 기반 1차 구현 + 에뮬레이터 검증. 운영 프로젝트 연결은 환경이 허용되면 이번에 시도하고, 아니면 절차를 문서화 |

**하지 않는 것(원칙 유지)**: 자유 채팅·댓글, 실명 랭킹·개인별 순위, 계정/이메일 수집, 카메라, 외부 광고·추적, 과도한 게이미피케이션, 야간 알림 기본 켜짐.

**외부 의존으로 코드로 끝낼 수 없는 항목**: 실제 학생·교사 사용성 테스트, 와플 등록, 실기기 QA(Android/iOS 실측), Firebase 운영 프로젝트의 결제·App Check 콘솔 강제 설정. 계획·준비물·검증 항목만 남기고 상태를 정직하게 표시한다.

---

## 2. 핵심 설계 결정

| ID | 결정 | 이유 | 영향 |
| --- | --- | --- | --- |
| V1 | 온보딩에서 빈 자리를 **자동 배정**하고, `자리 바꾸기`(대화상자·빈 책상/카드 클릭)로 언제든 변경 | 시작 마찰 1클릭 감소 | 첫 진입부터 바로 시작 가능, gas |
| V2 | **오늘의 목표**는 `mogaksil:v1:goal`에 `{date, text}`로 저장, 날짜가 다르면 없는 것으로 취급. 최대 40자, 제어문자 제거 | 칠판 "오늘 목표"의 실제 기능화 | 3D 칠판·기록 모달·발표 모드에 표시, 하루가 바뀌면 자동으로 비워짐 |
| V3 | 완료 알림은 **설정에서 직접 켤 때만** 권한 요청(기본 꺼짐). 표시는 서비스 워커 `showNotification`, 클릭 시 탭 포커스 | 알림 피로·권한 강요 방지. Android Chrome은 page Notification 미지원 | `notifications` 설정, `public/notification-sw.js` |
| V4 | Wake Lock은 설정에서 켤 때만, 집중·휴식 중이고 탭이 보일 때만 요청 | 화면 꺼짐 방지와 배터리 절충 | `keepAwake` 설정, 미지원 브라우저는 항목 비활성 |
| V5 | 성장 확장: 꽃(125분) 이후 **열매 50분마다 최대 3개**, 완료 블록마다 책상에 **책 1권(시각 최대 8권)** | 125분에서 멈추지 않고 꾸준히 쌓이는 목표 제공 | `fruitCount`, `booksOnDesk`, 화분 칩·기록·3D 소품 |
| V6 | **주간 목표**: 월요일 시작, 완료 블록 수 기준(기본 10블록, 1~50 설정). **주간 연속**은 목표를 채운 주가 연속으로 이어진 수(이번 주 미달성이면 지난주까지) | 엄격한 일일 streak의 부담 완화 | `weeklyStats`, `calcWeeklyStreak`, 4주 히트맵 |
| V7 | 백업은 JSON 파일 + `MGK1:` 기록 코드(gzip+base64url, 미지원 시 평문 base64url `MGK1P:`). 가져오기 시 모든 값 재검증 후 반영 | 서버 없이 기기 이동·초기화 대비 | `app/backup.ts`, 설정 → 데이터 |
| V8 | 품질 기준을 평균 28ms + **p95 45ms**로 보강하고, 저사양 추정(하드웨어 동시 스레드 4 이하 또는 메모리 4GB 이하 또는 저장소 절약 모드) 기기는 시작 DPR을 낮춘다 | 순간 튐으로 오판 방지, 저사양 초기 품질 보호 | `scene/quality.ts` |
| V9 | 3D는 **변화가 있을 때만 렌더**(on-demand). 시작 시 150프레임 보정 뒤 유휴 시 rAF 루프 정지. 가상 친구 시계·라벨만 바뀔 때는 렌더 없이 DOM만 갱신 | 모바일 배터리·발열 절감 | `scene/scene.ts` |
| V10 | 테마 3종(교실·도서관·노을), 실제 시각 기반 조명(아침·낮·저녁·밤), `빗소리` 선택 시 비 오는 창밖. 모두 색·조명만 바꾸며 외부 에셋 없음 | 교실 분위기 변화를 저비용으로 | `roomTheme` 설정, `room.ts` |
| V11 | 표시 설정: `theme`(system/light/dark), `highContrast`, `fontScale`(normal/large). 모두 `html[data-*]` 속성으로 CSS에 적용 | 저녁 자습·시력 보호·접근성 | `main.ts`가 적용, 설정 UI |
| V12 | 사운드는 6곡(빗소리·도서관·모닥불·카페·백색소음·파도) 16초·40kbps 모노 MP3로 다시 인코딩해 합계 500KB 이하 유지. 완료 시 배경음 자동 덕킹(1.2초) | 예산 유지하며 선택지 확대 | `scripts/gen_sounds.py`, `audio/engine.ts` |
| V13 | 키보드: `Space` 시작/일시정지/재개, `R` 3D 시점 초기화, `Ctrl/⌘+K` 명령 팔레트, `?` 명령 팔레트(단축키 안내). 입력·모달 포커스 중에는 가로채지 않음 | 마우스 없이 핵심 흐름 완주 | `ui/command-palette.ts`, `main.ts` |
| V14 | 3D 좌석 선택은 **자리 대화상자**(4×6 버튼, 키보드 가능)를 제공하고 빈 책상 클릭·2D 카드 클릭과 병행 | 3D 키보드 접근성 보완 | `ui/seat-dialog.ts` |
| V15 | Phase 2는 Cloud Functions 없이 **RTDB 보안 규칙 + 클라이언트 정리**로 1차 구현(무료 Spark 호환). 방 코드는 SHA-256 해시를 RTDB 키로 쓰고(`rooms/{hash}`, `roomIndex/{hash}`), 인덱스에는 해시·시각만 둔다. 만료·정리는 접속 중 클라이언트가 인덱스를 보고 수행(10분 무접속·24시간). Functions는 Phase 2.1 선택 강화 | Blaze 없이도 실제 동작·프라이버시 유지. 코드 노출 인덱스 방지 | `database.rules.json`, `src/realtime/*`, `ui/room-*.ts` |
| V16 | 방장은 `meta.hostUid`(익명 UID). 잠금·닫기는 규칙으로 호스트만. 좌석은 `seats/{seatId}` 트랜잭션 선점. **실제 참여자가 1명 이상이면** 그 좌석의 연습 친구를 치우고 남는 빈 자리에 최대 6명 연습 친구를 채운다(실제 0명이면 6명 그대로) | 설계 문구와 일치 | `selectors.ts`, `room-manager.ts` |
| V17 | Firebase 설정(`VITE_FIREBASE_*`)이 없으면 방 UI는 안내만 표시하고 모든 기존 기능은 로컬로 동작. Firebase SDK는 동적 import | Phase 1 번들·동작 무영향 | `realtime/firebase-adapter.ts` |
| V18 | 발표 모드: 전체 화면 큰 타이머·오늘 목표·오늘 요약·주간 목표·화분·연속 일수(+방 코드·참여 인원은 방 기능 활성 시) | 교사 프로젝터 요구를 현재 범위에서 먼저 제공 | `ui/projector.ts` |
| V19 | 리포트 카드(주간·월간)는 1080×1350 Canvas로 기기에서 PNG 저장. 서버 전송 없음 | 성장 확인·공유 최소 기능 | `ui/report-card.ts` |
| V20 | 업데이트 내역은 사용자 문장을 앞에 두고 세부(하위 항목)는 `<details>`로 접기 | 학생·교사가 읽기 쉽게 | `ui/update-log.ts` |

---

## 3. 데이터·저장 변경

- `Profile`: `accessory: 0 | 1 | 2`(기본 0, 없음/머리 묶음/헤드폰) 추가. 기존 저장값·백업은 0으로 보정.
- `TimerSettings` 추가 필드(기존 값은 기본값으로 채움):
  `weeklyGoalBlocks`(10, 1~50), `theme`('system'), `highContrast`(false), `fontScale`('normal'), `roomTheme`('classic'), `notifications`(false), `keepAwake`(false)
- `SoundId`: `cafe`, `white`, `waves` 추가
- 새 저장 키: `mogaksil:v1:goal` — `{ date: 'YYYY-MM-DD', text: string }` (1~40자, 없으면 키 제거)
- 백업 파일/기록 코드: `{ app:'mogaksil', version:1, exportedAt, profile, settings, sessions, active, goal }` (garden은 세션에서 재계산)
- Phase 2 RTDB(개념):
  - `roomIndex/{hash}: { createdAt, lastSeenAt }` (개인정보 없음)
  - `rooms/{hash}/meta: { name, hostUid, locked, createdAt, lastSeenAt }`
  - `rooms/{hash}/presence/{uid}: PresencePayload` (`nickname, avatarColor, lampColor, accessory, seatId, status, remainingSec, todayFocusMin, updatedAt`)
  - `rooms/{hash}/seats/{seatId}: uid`
  - `rooms/{hash}/reactions/{pushId}: { uid, kind, createdAt }`

---

## 4. 단계별 구현

### S1. 도메인·저장·백업 기반
- `domain/types.ts`, `domain/garden.ts`(열매·책 수), `domain/sessions.ts`(주간 통계·주간 연속·4주 히트맵·월간 통계), `domain/break-guide.ts`
- `app/storage.ts`(새 설정·목표 검증), `app/backup.ts`(생성·검증·기록 코드 인코딩/디코딩), `app/store.ts`, `app/bootstrap.ts`
- `app/controller.ts`: 자동 좌석·목표·백업 적용·사운드 미리듣기·완료 알림 호출
- 단위 테스트: weekly/heatmap, garden fruit/books, backup 코드 왕복, storage 신규 필드·goal, controller

### S2. 소리·알림·표시 설정
- `scripts/gen_sounds.py` 6곡(16초·40kbps, 합계 ≤500KB 재생성), `audio/sounds.ts`·`engine.ts`(6곡·미리듣기·덕킹)
- `app/notify.ts` + `public/notification-sw.js` + PWA workbox `importScripts`
- `app/wake-lock.ts`, `app/diagnostics.ts`
- `main.ts`: 테마·고대비·글자 크기 적용, 설치 배너(`beforeinstallprompt`), 전역 단축키, 알림·웨이크락 연결

### S3. 3D 장면·성능
- `scene/quality.ts`: p95·저사양 초기 DPR, 샘플 테스트
- `scene/room.ts`: 테마 3종·시간대/비 앰비언스·칠판 목표 문구
- `scene/avatars.ts`: 액세서리 3종(인스턴싱), 열매, 책 더미, 응원 바운스
- `scene/scene.ts`: on-demand 렌더·보정 구간·`cheer()`·`SceneViewModel` 확장

### S4. UI 기능
- 온보딩: 자동 좌석 안내 문구, 아바타 꾸미기 선택
- HUD·상단바: 목표 버튼·자리 바꾸기·발표 모드·명령 팔레트 버튼, 주간 목표·성장 라벨, 휴식 가이드
- 대화상자: `ui/goal-dialog.ts`, `ui/seat-dialog.ts`, `ui/command-palette.ts`, `ui/projector.ts`
- 기록·성장(`ui/stats.ts`): 이번 주 목표 진행률, 주간 연속, 4주 히트맵, 열매·책, 주간/월간 리포트 저장
- 리포트(`ui/report-card.ts`), 설정(`ui/settings.ts`): 새 설정 전부·사운드 미리듣기·데이터(내보내기/가져오기/기록 코드/진단 복사/초기화)
- 업데이트 내역: `<details>` 접기

### S5. 스타일·접근성
- 다크 테마 변수·고대비·큰 글자, 새 대화상자·명령 팔레트·발표 모드·설치 버튼 스타일
- axe: 온보딩·2D 교실·기록·설정·다크 테마·발표 모드 검사

### S6. Phase 2 Firebase 실시간 방 (RTDB 규칙 기반)
- `database.rules.json` + `firebase.json`(에뮬레이터 설정), 규칙 테스트
- `src/realtime/code.ts`(코드 생성·해시), `types.ts`, `local-backend.ts`, `firebase-adapter.ts`(동적 import), `room-manager.ts`
- `ui/room-dialogs.ts`(방 만들기/코드 입장/방 상태), `ui/room-host.ts`(코드·QR·인원·합계·익명 보기·잠금·닫기)
- 반응 3종 UI(3D 말풍선·2D 카드), presence 연결/오프라인 폴백, `?room=CODE`
- 테스트: 에뮬레이터 규칙 테스트(가능 시), 클라이언트 단위 테스트(인메모리/모의 어댑터), E2E(에뮬레이터 또는 모의 어댑터)

### S7. 검증·배포
- `npm run typecheck`, `npm run test`, `npm run e2e`, `npm run size`
- ego-browser 수동 점검(3D 테마·발표 모드·다크 테마·모바일)
- 커밋·푸시·GitHub Pages 배포 확인, `docs/UPDATELOG.md` 기록

---

## 5. 테스트 계획

| 구분 | 추가 케이스 |
| --- | --- |
| 단위 | `weeklyStats` 월요일 경계·목표 달성, `calcWeeklyStreak`(이번 주 포함/미포함/끊김), `heatmapWeeks` 28칸·미래칸, `fruitCount`/`booksOnDesk`, 백업 직렬화·기록 코드 왕복·손상 코드 거부, 새 설정/목표 sanitize, 컨트롤러 자동 좌석·목표·백업 적용·완료 알림, 품질 p95·저사양 |
| E2E | 자동 좌석으로 즉시 시작, 목표 적기→칠판/기록 반영, Space 단축키, 명령 팔레트, 자리 대화상자, 주간 목표·히트맵·리포트 다운로드, 백업 내보내기·가져오기, 다크 테마 axe, 발표 모드, 설정(알림 토글·테마·큰 글자·고대비), 모바일 390px 오버플로 없음 |
| 규칙/백엔드 | 방 생성·코드 해시, 잠긴 방 입장 거절, 좌석 동시 선점 1명 성공, 남의 presence/좌석 수정 거절, 반응 3종·기간, 호스트만 잠금·닫기, 만료 방 정리 |

---

## 6. 구현 현황 (작업 후 갱신)

- [x] S1 도메인·저장·백업 — 단위 테스트 13파일 130개 통과
- [x] S2 소리·알림·표시 설정 — 사운드 6종(약 482KB)·알림·웨이크락·진단·설치
- [x] S3 3D 장면·성능 — on-demand 렌더·p95/저사양·테마 3종·시간대/비·액세서리·열매·책·응원
- [x] S4 UI 기능 — 목표·자리·발표 모드·명령 팔레트·주간 목표/히트맵/리포트·백업
- [x] S5 스타일·접근성 — 다크·고대비·큰 글자·axe(라이트·다크) 위반 0
- [x] S6 Firebase 실시간 방 — 익명 인증·RTDB 규칙(Cloud Functions 없이)·방/교사 UI·반응·오프라인 폴백·자동 정리, 규칙 테스트 41개·방 E2E 2개 통과, 운영 프로젝트 `mogaksil-study-room`에 규칙·익명 인증 배포
- [x] S7 검증·배포 — 단위 146개, E2E 20개, 방 E2E 2개, 규칙 41개 통과. gzip 295.1KB(방 코드 포함)·사운드 471.2KB. GitHub Pages 재배포

> 구현 결과·검증 수치·외부 의존으로 남긴 항목은 작업 완료 시 이 절에 기록한다.

### 6.1 검증 결과 (2026-12-24)

| 항목 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm run test` | 14개 파일 146개 통과 |
| `npm run e2e` | 20개 통과 (라이트·다크 axe, 모바일 390px 포함) |
| `npm run test:rules` | 41개 통과 (에뮬레이터) |
| `npm run e2e:rooms` | 2개 통과 (에뮬레이터, 두 브라우저) |
| `npm run size` | gzip 합계 295.1KB(방 코드 포함), 사운드 471.2KB |
| 운영 배포 | Firebase 프로젝트 `mogaksil-study-room`에 RTDB 규칙·익명 인증 배포, GitHub Pages에 `VITE_FIREBASE_*` 변수로 빌드 |

> **추가 (2026-12-24)**: 교사 Google 로그인·관리자 페이지(`admin.html`, 관리자 `ketarou85@gmail.com`)·교사 허용 목록·미승인 교사 승인 요청(이메일·관리자 대기 목록)·학생 방 링크 제한을 추가했습니다. 이어서 실시간 방의 서버 쓰기·읽기를 줄이는 비용 최적화를 적용했습니다. 단위 15개 파일 162개, 규칙 83개, 로컬 E2E 20개, 에뮬레이터 E2E 4개 통과, gzip 315.0KB. 상세: [`TEACHER_AUTH_PLAN.md`](./TEACHER_AUTH_PLAN.md), [`BACKEND_COST_OPTIMIZATION.md`](./BACKEND_COST_OPTIMIZATION.md)

### 6.2 계획과 달라진 점·남긴 것

- Phase 2는 Cloud Functions·App Check 없이 **RTDB 보안 규칙 + 클라이언트 정리**로 1차 구현했다(무료 Spark 호환). Functions 기반 코드 발급·강한 App Check는 Phase 2.1 강화 항목으로 남긴다.
- 실기기(iOS·Android) 2대 현장 점검, 실제 학생·교사 사용성 테스트, 와플 등록, 월간 리포트 공유·학급 공동 목표는 외부 환경이 필요한 후속 작업으로 남겼다.
- 구현 결과는 실제 배포 주소에서 두 브라우저로 확인했다.
