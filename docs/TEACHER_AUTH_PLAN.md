# 교사 Google 로그인·관리자 페이지 — 구현 계획 및 결과

| 항목 | 내용 |
| --- | --- |
| 작성일 | 2026-12-24 |
| 범위 | 관리자·승인된 교사만 모각실 전체 기능 이용, 관리자 페이지에서 교사 Google 계정 허용 목록 관리, 미승인 교사의 사용 권한 요청 알림·이메일 |
| 백엔드 | Firebase Authentication(Google·익명) + Realtime Database 보안 규칙 (Cloud Functions 없이 무료 Spark 호환) |
| 관리자 | `ketarou85@gmail.com` (Google 계정, 이메일 확인 완료) |
| 관리자 페이지 | `admin.html` → 운영 `https://wbmaker2.github.io/study-room-3d/admin.html` |

## 1. 접근 제어 모델

| 사용자 | 들어오는 길 | 할 수 있는 일 |
| --- | --- | --- |
| 관리자 (`ketarou85@gmail.com`) | 메인 사이트 Google 로그인 · 관리자 페이지 Google 로그인 | 전체 기능 + 교사 계정 등록·삭제, 승인 대기 요청 승인·삭제 |
| 승인된 교사 (관리자가 등록한 Google 계정) | 메인 사이트 Google 로그인 | 전체 기능(혼자 모드·기록·방 만들기·교사 화면) |
| 미승인 Google 계정 | 메인 사이트 Google 로그인 | 이용 불가. "관리자에게 사용 권한을 요청하겠습니까?" 알림에서 요청 가능 |
| 학생 | 선생님이 공유한 방 링크 `?room=CODE` | **지금 열려 있는 방**에 한해 익명으로 참여. 방 만들기 버튼 없음 |
| Firebase 설정 없는 로컬 빌드 | 메인 사이트 | 기존처럼 로컬 모드(개발·테스트용) |

- Google 로그인이 필요한 화면은 승인 전까지 자습실 기능(타이머·기록·방)을 열지 않는다.
- 학생은 `?room=CODE` 링크로 들어와도 방이 실제로 존재하고 잠겨 있지 않을 때만 학생 모드로 들어간다. 없는 방·잠긴 방·잘못된 코드는 안내 화면에서 막고, `교사 로그인으로 가기` 링크만 제공한다.
- 즉 `?room=아무문자` 같은 주소로 교사 로그인을 우회해 자습실을 쓰는 경로를 막았다.

## 2. 관리자 페이지 (`admin.html`)

- 별도 Vite 멀티 페이지 엔트리(`admin.html` + `src/admin/main.ts` + `src/styles/admin.css`). 앱 셸 PWA 캐시에서는 제외해 항상 최신 빌드로 열린다.
- Google 로그인 후 이메일이 `ketarou85@gmail.com`이고 이메일이 확인된 계정일 때만 대시보드를 보여 준다. 다른 Google 계정은 "관리자 계정이 아니에요" 안내와 계정 전환 버튼만 보여 준다.
- 대시보드 기능
  - **승인 대기 요청**: 미승인 교사가 보낸 요청 목록(이메일·요청자 이름·요청 시각). `승인`을 누르면 교사로 등록하고 요청을 정리한다. `요청 삭제`로 거절할 수 있다.
  - **등록된 교사**: 관리자 계정(삭제 불가) + 관리자가 등록한 교사 목록. 이메일을 직접 입력해 `교사 추가`할 수 있고, `삭제` → `정말 삭제` 2단계 확인으로 이용 권한을 해제한다.
  - 모든 목록은 Realtime Database 실시간 구독으로 갱신된다.
- 입력 검증: 이메일 형식, 관리자 계정 제외, 중복 등록 안내, 오류·성공 메시지는 `role="status"`/`role="alert"`로 읽어 준다.

## 3. 교사 로그인 화면 (`src/ui/login-gate.ts`)

- 로그인 전: 브랜드·안내·`Google 계정으로 로그인` 버튼·`관리자 페이지` 링크. 로그인 팝업이 차단되면 리디렉션 로그인으로 넘어간다.
- 미승인 Google 계정으로 로그인하면:
  1. "관리자에게 사용 권한을 요청하겠습니까?" 모달이 자동으로 뜬다(취소 가능).
  2. `요청`을 누르면 `/accessRequests/{emailKey}`에 요청을 저장하고 `ketarou85@gmail.com`으로 승인 요청 이메일을 보낸다.
  3. "승인을 기다리고 있어요" 화면이 되고, 관리자가 승인하면 `/teachers/{emailKey}` 변경을 감지해 **자동으로 자습실 화면이 열린다**.
  4. 이미 요청한 계정은 다시 로그인해도 대기 화면을 보여 주며, 요청이 없을 때만 모달이 자동으로 뜬다. `취소` 후에는 "관리자에게 사용 권한 요청" 버튼으로 다시 열 수 있다.
- 승인된 뒤 관리자가 등록을 해제하면 즉시 로그아웃하고 "관리자에 의해 이용 권한이 해제됐어요" 안내와 함께 로그인 화면으로 돌아간다.
- 설정 대화상자의 `교사 계정`에서 로그인한 이메일·관리자 여부·로그아웃(관리자는 관리자 페이지 링크)을 확인할 수 있다.
- 학생 모드 온보딩에서는 `학생 참여 모드` 표시와 함께 계정 안내 문구가 달라지고, 설정에 학생 참여 모드 안내가 나온다.

## 4. 승인 요청 이메일

- 요청 문구(그대로 사용)
  - 알림 제목/질문: `관리자에게 사용 권한을 요청하겠습니까?`
  - 이메일 본문 첫 줄: `교실 재판소 판정 토론 사용 승인 권한 승인 요청이 들어왔습니다.`
- 구현: `src/auth/request-email.ts`에서 FormSubmit AJAX(`https://formsubmit.co/ajax/ketarou85@gmail.com`)로 JSON POST.
  - `_subject`, `_template: table`, `_captcha: false`, 요청자 `name`·`email`, 본문에 요청 계정·요청 시각(KST)·관리자 페이지 주소를 담는다.
  - Cloud Functions 없이 무료로 메일을 보내기 위한 선택이며, API 키 같은 비밀 값은 저장하지 않는다.
  - **첫 요청(또는 설정 확인 메일) 때 관리자 메일함으로 오는 FormSubmit 확인(Activate Form) 링크를 한 번 눌러야** 이후 요청 메일이 실제로 배달된다.
  - 확인 전이거나 네트워크 문제로 메일 발송이 실패해도 요청은 Realtime Database에 남아 관리자 페이지 `승인 대기 요청`에 바로 표시된다. 이 경우 화면에는 "승인 요청을 접수했어요. 관리자 페이지의 승인 대기 목록에 표시..." 안내가 나온다.
  - 에뮬레이터 테스트에서는 실제 메일을 보내지 않고 성공으로 처리한다.
- 보안 정책(CSP): Firebase가 설정된 빌드에서만 `script-src`에 `https://apis.google.com`(Google 로그인 팝업 보조), `frame-src`에 Firebase Auth 도메인·`https://accounts.google.com`, `connect-src`에 `https://formsubmit.co`를 추가했다.

## 5. Firebase 데이터 구조와 보안 규칙

- `/teachers/{emailKey}`: `{ email, active, addedAt, addedBy }`
  - `emailKey` = 소문자 이메일의 모든 점(`.`)을 쉼표(`,`)로 바꾼 RTDB 키 (예: `teacher.kim@gmail.com` → `teacher,kim@gmail,com`).
- `/accessRequests/{emailKey}`: `{ email, uid, displayName, requestedAt }`
- 관리자 판별: `auth.token.email.toLowerCase() === 'ketarou85@gmail.com'` + `email_verified == true` (규칙에 하드코딩, 삭제 불가).
- 읽기/쓰기 규칙 요약
  - `/teachers`: 전체 읽기는 관리자만. Google 사용자는 자기 `emailKey` 항목만 읽기 가능(승인 확인·실시간 해제 감지). 쓰기는 관리자만, 이메일 정규화·형식·키 일치·`active` 불리언·서버 시각 검증.
  - `/accessRequests`: 전체 읽기·쓰기(삭제 포함)는 관리자만. Google 사용자는 자기 키에서만 본인 이메일·본인 `uid`로 요청 생성/읽기 가능. 익명 사용자는 만들 수 없음.
  - 방 만들기·호스트 조작(`rooms/$hash/meta` 생성/수정, `roomIndex` 생성/호스트 삭제, 호스트 잠금): 관리자 또는 `/teachers/{emailKey}.active === true`인 교사만. 익명 학생은 불가.
  - 학생(익명 포함)은 방 코드 해시를 아는 방에서 좌석 선점·자기 presence·반응·하트비트·만료 방 정리만 가능(기존 Phase 2 규칙 유지).
- 클라이언트의 `src/auth/access-service.ts`는 `onAuthStateChanged` + `/teachers/{emailKey}`·`/accessRequests/{emailKey}` 실시간 구독으로 승인/대기/해제를 판단한다.

## 6. 파일

- `src/auth/access.ts`: 관리자 이메일, 이메일 정규화·`emailKey`, 이메일 검증, 허용 목록·요청 파서 (순수)
- `src/auth/request-email.ts`: 승인 요청 이메일 문구·FormSubmit 페이로드·응답 해석 (순수)
- `src/auth/firebase-runtime.ts`: 기본 Firebase 앱·Auth·DB·에뮬레이터 연결, Google 로그인(팝업→리디렉션 폴백), 로그아웃, 방 사용자(익명/교사) 보장
- `src/auth/access-service.ts`: 로그인 게이트 감시, 승인 요청 제출, 관리자 허용 목록 쓰기
- `src/ui/login-gate.ts`, `src/ui/guest-notice.ts`: 로그인·승인 대기·요청 모달·학생 방 안내 화면
- `src/realtime/guest-entry.ts`: 학생 방 링크 검증(방 존재·잠금 확인)
- `src/admin/main.ts`, `admin.html`, `src/styles/admin.css`: 관리자 페이지
- `src/ui/settings.ts`, `src/ui/onboarding.ts`, `src/ui/classroom.ts`, `src/ui/room-dialogs.ts`, `src/ui/command-palette.ts`: 계정 표시·로그아웃·학생 모드 제한
- `src/realtime/firebase-room.ts`: 공용 Firebase 런타임 사용(교사 Google 세션 또는 학생 익명 세션)
- `vite.config.ts`: 멀티 페이지 빌드, CSP 확장, 관리자 페이지 PWA 캐시 제외
- `database.rules.json`, `scripts/test-room-rules.mjs`, `tests/rooms/auth.spec.ts`, `tests/rooms/rooms.spec.ts`, `tests/rooms/helpers.ts`, `tests/unit/access.test.ts`

## 7. 검증 결과 (2026-12-24)

| 항목 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm run test` | 15개 파일 162개 통과 (비용 최적화 테스트 포함) |
| `npm run e2e` | 20개 통과 (로컬 모드 기존 흐름 유지) |
| `npm run test:rules` | 83개 통과 (관리자·교사 허용 목록·승인 요청·승인 취소·권한 없는 생성 거부·일시정지 검증 포함) |
| `npm run e2e:rooms` | 4개 통과 (에뮬레이터 Google 로그인·미승인 요청→관리자 승인→자동 열림·교사 등록/해제 즉시 반영·관리자 페이지 접근 제한·방 흐름; 로그인/관리자/거절 화면 axe 위반 0) |
| `npm run size` | gzip 합계 315.0KB (예산 500KB), 사운드 471.2KB |

> 이어서 실시간 방의 서버 사용 비용 최적화를 적용했습니다. 상세 내용은 [`BACKEND_COST_OPTIMIZATION.md`](./BACKEND_COST_OPTIMIZATION.md)에 있습니다.
| 운영 Firebase | `mogaksil-study-room`에 Google 로그인 공급자·새 보안 규칙 배포, 승인 도메인 `wbmaker2.github.io`·`localhost`·`127.0.0.1` 등록 |
| 운영 OAuth 확인 | 운영 빌드에서 Google 로그인 팝업이 `accounts.google.com` 로그인 화면까지 오류 없이 이동함을 확인 |

## 8. 남긴 것·주의

- 실제 Google 계정으로 운영 로그인·메일 수신을 끝까지 확인하려면 관리자(`ketarou85@gmail.com`)가 한 번 로그인하고, `ketarou85@gmail.com` 메일함의 FormSubmit 확인(Activate Form) 메일을 눌러야 한다.
- Cloud Functions 기반의 서버 측 승인 강제(커스텀 클레임)·메일 발송은 무료 Spark 요금제 범위 밖의 선택 강화 항목으로 남긴다. 현재는 Firebase Auth + RTDB 규칙 + 관리자 페이지로 접근을 강제한다.
- 학생이 방에서 나가거나 방이 닫힌 뒤 이미 열려 있던 탭은 기존처럼 혼자 모드로 이어서 공부할 수 있다(새로고침 시에는 교사 로그인 또는 유효한 방 링크가 필요).
