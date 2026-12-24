# 모각실 Phase 2 — Firebase 백엔드 계획

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-23 |
| 기준 문서 | [`design/study-room-3d.md`](./design/study-room-3d.md) v0.1, [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) v1.0 |
| 대체 범위 | 설계 §6.3·구현 계획 §10의 Supabase 방 데이터 계획을 Firebase로 대체 |
| 범위 | Phase 2 실시간 방(방 코드·QR, presence, 좌석 동기화, 반응 3종, 교사 모드, 자동 만료)의 백엔드 설계와 구현 계획 |
| 프론트 배포 | 기존대로 GitHub Pages (`https://<계정>.github.io/study-room-3d/`) |
| 예상 공수 | 3.5~4.5일 (에뮬레이터·보안 규칙 테스트 포함) |

---

> **구현 현황 (2026-12-24)**: 이 계획의 1차 구현은 Cloud Functions·App Check 없이 **Realtime Database 보안 규칙 + 클라이언트 정리**로 완료했고, 이어서 **교사 Google 로그인·관리자 페이지·허용 목록·사용 권한 요청**을 같은 Spark 호환 방식으로 추가했다. 교사 Google 로그인·관리자 페이지·승인 요청 메일·보안 규칙 상세는 [`TEACHER_AUTH_PLAN.md`](./TEACHER_AUTH_PLAN.md)에, 실시간 방의 서버 쓰기·읽기 최적화는 [`BACKEND_COST_OPTIMIZATION.md`](./BACKEND_COST_OPTIMIZATION.md)에 정리했다. 방 생성은 클라이언트가 무작위 6자리 코드의 SHA-256 해시 키에 `meta`를 쓰고 `roomIndex`에 시각만 남기며, 방 닫기는 호스트·만료 방 정리는 접속 중인 클라이언트가 `roomIndex`를 보고 수행한다. 아래 Functions·App Check 설명은 Phase 2.1 선택 강화 계획으로 남긴다. 구현 파일: `database.rules.json`, `src/realtime/*`, `src/app/room.ts`, `src/ui/room-dialogs.ts`, `src/ui/host-dialog.ts`. 검증: 규칙 테스트 41개, 방 E2E 2개(에뮬레이터). 운영 프로젝트 `mogaksil-study-room`에 규칙과 익명 인증을 배포했다.

---

## 1. 요약

- **Firebase 프로젝트 1개**에 `Anonymous Auth` + `App Check` + `Realtime Database` + `Cloud Functions`(호출형·예약형)를 조합한다.
- **Firestore·Firebase Hosting·Analytics는 쓰지 않는다.** 프론트는 지금처럼 정적 PWA로 GitHub Pages에 올리고, Phase 2 코드는 Firebase 설정이 있을 때만 동적 import한다.
- 방·좌석 점유·presence·반응은 **Realtime Database(RTDB)** 한 곳에 둔다. RTDB는 `onDisconnect()`로 탭이 닫히는 순간 접속을 자동 제거할 수 있고, 좌석은 `transaction`으로 원자적으로 선점할 수 있어 설계의 "먼저 도착한 사람이 자리를 가진다"를 서버에서 보장한다.
- 방 생성·방 닫기·만료 정리는 **Cloud Functions**가 맡는다. 방 코드 발급·정원·이름 검증을 서버에서 하고, 예약 함수가 10분 무접속 방과 24시간 지난 방을 지운다.
- 계정·실명·이메일·IP 저장은 없다. 신원은 익명 인증 UID 하나뿐이고, 방장은 방을 만들 때의 UID(`meta.hostUid`)로만 구분한다.
- Blaze 요금제가 필요하다(Cloud Functions·예약 실행). 교실 규모(방 1개, 24명)에서는 무료 한도 안에 들어올 가능성이 크지만 **예산 알림을 반드시 건다.**

### 1.1 Supabase 설계와의 대응

| 설계(§6.3·§10) | Firebase 대체 | 비고 |
| --- | --- | --- |
| `rooms` 테이블 | RTDB `rooms/{CODE}/meta` | `code, name, hostUid, locked, createdAt, lastSeenAt` |
| `host_token_hash` + RPC 검증 | 익명 인증 UID `meta.hostUid` | 방장 기기 = 방을 만든 브라우저의 익명 UID |
| RLS 정책·해시 검증 RPC | RTDB Security Rules + 호출형 함수 | 클라이언트는 규칙, 삭제·코드 발급은 함수 |
| Supabase Realtime presence | RTDB `rooms/{CODE}/presence/{uid}` + `onDisconnect().remove()` | 탭 종료·네트워크 끊김 자동 정리 |
| presence만으로 좌석 충돌 검사 | RTDB `seats/{seatId}` **트랜잭션 선점** + `onDisconnect` | 먼저 성공한 사람이 자리를 가짐 |
| 반응 broadcast(3초) | RTDB `reactions/{pushId}` push + 3초 말풍선 + 함수가 30초 뒤 정리 | 저장·누적 없음 |
| `pg_cron` + `cleanup_rooms()` | Cloud Scheduler + 예약 함수 `cleanupRooms` | 1분 주기, 10분/24시간 규칙 |
| `VITE_SUPABASE_*` | `VITE_FIREBASE_*` | 설정이 없으면 Phase 1과 완전히 동일하게 동작 |

---

## 2. 아키텍처

```text
[GitHub Pages: 정적 PWA]
   │  Phase 1: 로컬만 (네트워크 0)
   │  Phase 2: 설정이 있을 때만 동적 import
   ├── Firebase Anonymous Auth ──► uid (익명 신원)
   ├── App Check (reCAPTCHA) ────► 요청이 우리 앱에서 왔는지 확인
   ├── RTDB (asia-southeast1)
   │     rooms/{CODE}/meta
   │     rooms/{CODE}/presence/{uid}
   │     rooms/{CODE}/seats/{seatId}
   │     rooms/{CODE}/reactions/{pushId}
   └── Cloud Functions (asia-southeast1, Node 22)
         createRoom(name)             호출형 · 코드 발급·생성 제한
         closeRoom(code)              호출형 · 방장 확인 후 방 전체 삭제
         cleanupRooms()               예약(1분) · 만료 방·오래된 반응·고아 좌석 정리
         resetHostPresence?           (선택) 강퇴·신고는 Phase 2.5
```

### 2.1 핵심 흐름

1. **방 만들기(교사)**: `signInAnonymously` → `createRoom(name)` 호출 → 함수가 6자리 코드 생성·중복 확인·`meta` 생성(`hostUid = uid`) → 교사 화면에 코드·QR 표시. URL은 `?room=CODE`.
2. **입장(학생)**: `?room=CODE` 또는 코드 입력 → `rooms/CODE/meta` 읽기 → 잠겼으면 거절, presence 수 24명 이상이면 거절 → 좌석 선택 → `seats/{seatId}` 트랜잭션 → 성공 시 `presence/{uid}` 쓰기 + `onDisconnect().remove()` 등록(내 presence·내 좌석). 실패하면 "다른 자리를 골라 주세요" 후 좌석 선택으로 복귀.
3. **상태 공유**: 집중/휴식/자리 비움 상태가 바뀔 때 즉시, 집중 중에는 15초마다 `remainingSec` 갱신. 수신 측은 받은 시각 기준으로 남은 시간을 로컬 보간한다. `todayFocusMin`은 기기 로컬 세션 합계로, 세션 완료 시 갱신한다.
4. **반응**: `reactions`에 push(`kind`는 `focus`·`break`·`cheer`만). 1인 10초 1회 제한, 수신 시 3초 말풍선만 표시하고 누적하지 않는다. 함수가 30초 지난 항목을 지운다.
5. **방장(교사)**: `meta.hostUid === uid`일 때만 교사 화면. 참여 인원(presence 수), 학급 전체 집중 시간 합(`todayFocusMin` 합), 익명 번호 보기(로컬 매핑), 방 잠금(`meta.locked`), 방 닫기(`closeRoom` 호출).
6. **자리 비움**: 60초 무입력 또는 탭 숨김 → `status: 'away'`. 탭을 닫으면 `onDisconnect`가 presence와 좌석을 자동 제거한다.
7. **오프라인 폴백**: `navigator.onLine === false` 또는 RTDB `.info/connected`가 끊기면 로컬 어댑터로 전환하고 상단 배너로 알린다. 진행 중 타이머는 절대 중단하지 않고, 복귀 시 방이 남아 있으면 재입장(좌석이 이미 없으면 다시 선택)한다.
8. **만료**: `cleanupRooms`가 1분마다 ① presence가 비었고 `lastSeenAt`이 10분 넘은 방, ② `createdAt`이 24시간 넘은 방을 삭제한다. `seats`에 있지만 presence에 없는 고아 좌석, 30초 넘은 반응도 함께 정리한다.

---

## 3. 데이터 모델 (Realtime Database)

```jsonc
{
  "rooms": {
    "7K2M9Q": {
      "meta": {
        "name": "2학년 3반 시험기간 자습실",
        "hostUid": "firebase-anon-uid",
        "locked": false,
        "createdAt": 1798024200000,   // ServerValue.TIMESTAMP
        "lastSeenAt": 1798024800000   // 클라이언트 하트비트(60초) 또는 함수 갱신
      },
      "presence": {
        "firebase-anon-uid": {
          "nickname": "초록고래",
          "avatarColor": "#3b82f6",
          "lampColor": "#fbbf24",
          "seatId": "r2c4",
          "status": "focusing",       // focusing | break | away
          "remainingSec": 842,
          "todayFocusMin": 50,
          "updatedAt": 1798024215000  // ServerValue.TIMESTAMP
        }
      },
      "seats": {
        "r2c4": "firebase-anon-uid"   // 좌석 → 점유 uid (트랜잭션으로 선점)
      },
      "reactions": {
        "-Nxyz...": {
          "uid": "firebase-anon-uid",
          "kind": "cheer",            // focus | break | cheer
          "createdAt": 1798024216000
        }
      }
    }
  },
  "rateLimits": {
    "firebase-anon-uid": { "roomCreates": "a1b2c3" } // 함수 전용, 최근 생성 시각 목록
  }
}
```

- **시간은 모두 서버 시각**: `createdAt`·`updatedAt`·`lastSeenAt`은 `ServerValue.TIMESTAMP`(`.sv`)로 쓰고, 규칙은 `now`와의 차이로 검증한다. 기기 시계가 틀려도 만료 판정이 흔들리지 않는다.
- **`isHost`는 저장하지 않는다.** `meta.hostUid === auth.uid`로 매번 계산한다.
- **방 코드**: `A-Z`·`2-9` 중 `O, I, 0, 1`을 뺀 32문자 6자리(`^[A-HJ-NP-Z2-9]{6}$`, 약 10.7억 가지). 함수가 `crypto.randomInt`로 생성한다.
- **방 이름**: 2~30자, 제어문자 제거, 렌더는 항상 `textContent`.
- **presence의 `todayFocusMin`**: 교사 화면의 학급 합계용. 클라이언트가 보내는 값이므로 **참고용 합계**이며 순위·개인별 공개에는 쓰지 않는다(설계의 개인정보 원칙 유지). 필요하면 Phase 2.5에서 세션 완료 시 함수 검증으로 강화한다.

---

## 4. 보안 규칙과 함수

### 4.1 RTDB Security Rules (개념)

```jsonc
{
  "rules": {
    ".read": false,
    ".write": false,
    "rooms": {
      "$code": {
        "meta": {
          // meta 생성·삭제는 Cloud Functions(Admin SDK)만. 규칙은 잠금·하트비트만 허용.
          "locked": {
            ".write": "auth != null && data.parent().parent().child('meta/hostUid').val() === auth.uid",
            ".validate": "newData.isBoolean()"
          },
          "lastSeenAt": {
            ".write": "auth != null && data.parent().parent().child('presence').child(auth.uid).exists()",
            ".validate": "newData.isNumber() && newData.val() <= now + 5000 && newData.val() >= now - 120000"
          }
        },
        "presence": {
          ".read": "auth != null && root.child('rooms').child($code).child('meta').exists()",
          "$uid": {
            ".write": "auth != null && auth.uid === $uid && (!newData.exists() || root.child('rooms').child($code).child('meta').exists())",
            ".validate": "newData.hasChildren(['nickname','avatarColor','lampColor','seatId','status','remainingSec','todayFocusMin','updatedAt']) && newData.child('nickname').isString() && newData.child('nickname').val().matches(/^.{2,10}$/) && newData.child('avatarColor').val().matches(/^#[0-9a-fA-F]{6}$/) && newData.child('status').val().matches(/^(focusing|break|away)$/) && newData.child('seatId').val().matches(/^r[0-3]c[0-5]$/) && newData.child('remainingSec').isNumber() && newData.child('remainingSec').val() >= 0 && newData.child('remainingSec').val() <= 5400 && newData.child('todayFocusMin').isNumber() && newData.child('todayFocusMin').val() >= 0 && newData.child('todayFocusMin').val() <= 1440"
          }
        },
        "seats": {
          ".read": "auth != null && root.child('rooms').child($code).child('meta').exists()",
          "$seatId": {
            ".write": "auth != null && ((!data.exists() && newData.val() === auth.uid && root.child('rooms').child($code).child('presence').child(auth.uid).exists()) || (data.val() === auth.uid && (!newData.exists() || newData.val() === auth.uid)))",
            ".validate": "$seatId.matches(/^r[0-3]c[0-5]$/) && newData.isString() && newData.val().length > 10"
          }
        },
        "reactions": {
          ".read": "auth != null && root.child('rooms').child($code).child('meta').exists()",
          "$pushId": {
            ".write": "auth != null && !data.exists() && newData.child('uid').val() === auth.uid && root.child('rooms').child($code).child('presence').child(auth.uid).exists()",
            ".validate": "newData.hasChildren(['uid','kind','createdAt']) && newData.child('kind').val().matches(/^(focus|break|cheer)$/) && newData.child('createdAt').isNumber() && newData.child('createdAt').val() <= now + 5000"
          }
        }
      }
    }
  }
}
```

- 예시는 개념 규칙이다. 실제 구현 시 `presence`의 `lampColor`·`updatedAt` 검증, 문자열 길이·제어문자 제한, 24명 정원은 **입장 함수/트랜잭션**에서 확인한다(RTDB 규칙만으로는 "presence 수 < 24"와 좌석 동시 선점을 깔끔하게 보장하기 어렵다).
- **읽기 범위 최소화**: `rooms/$code` 아래 `meta`·`presence`·`seats`·`reactions`만 인증된 사용자에게 읽기 허용. `rateLimits`는 함수(Admin SDK)만 접근한다.
- **삭제 권한**: 방 전체 삭제·`meta` 생성은 규칙에서 막고 `createRoom`·`closeRoom`·`cleanupRooms` 함수만 Admin SDK로 수행한다.
- **닉네임**: 클라이언트 검증(2~10자, 제어문자·반복·금칙어) + 규칙의 길이·형식 검증. 금칙어 목록 전체를 규칙에 넣지 않고 함수 `createRoom`/`closeRoom`과 렌더 수준(`textContent`)에서 방어한다.
- **규칙 테스트**: `@firebase/rules-unit-testing`으로 RTDB 에뮬레이터에서 아래를 자동 검증한다.
  - 남의 presence·좌석을 쓰거나 지울 수 없다.
  - 잠긴 방(`meta.locked === true`)에는 새 presence를 만들 수 없다(호스트·기존 참여자 제외 규칙 또는 함수 처리).
  - 좌석 트랜잭션은 두 클라이언트가 동시에 같은 자리를 골라도 한 명만 성공한다.
  - 반응은 정해진 3종·본인 uid·현재 시각 근처만 쓸 수 있다.
  - 호스트가 아닌 사용자는 `meta.locked`를 바꿀 수 없다.

### 4.2 Cloud Functions (TypeScript, 리전 `asia-southeast1` — RTDB와 같은 리전)

| 함수 | 종류 | 하는 일 | 보호 |
| --- | --- | --- | --- |
| `createRoom` | 호출형(onCall) | App Check 확인 → 익명 UID 확인 → 방 이름 검증(2~30자) → 6자리 코드 생성(중복 시 재시도, 최대 5회) → `meta` 생성(`hostUid`, `createdAt` 서버 시각) → `{ code }` 반환. 최근 10분 생성 3회 초과 시 거절 | App Check 강제, UID별 생성 제한, `rateLimits/{uid}`는 Admin SDK만 기록 |
| `closeRoom` | 호출형(onCall) | `meta.hostUid === uid` 확인 후 `rooms/{code}` 전체 삭제(Admin SDK) | App Check, 호스트 검증 |
| `joinRoom` (선택) | 호출형(onCall) | 잠금·정원(24명)·좌석 점유 확인 후 좌석 트랜잭션과 presence 초기화를 한 번에 처리. 동시 입장이 잦지 않으면 클라이언트 트랜잭션 + 규칙으로 대체 가능 | App Check, UID별 입장 시도 제한 |
| `cleanupRooms` | 예약(onSchedule, 1분) | ① presence가 비었고 `lastSeenAt`이 10분 초과, ② `createdAt`이 24시간 초과인 방 삭제. 30초 지난 반응과 presence 없는 고아 좌석 정리. 처리 건수만 로그로 남김(닉네임·방 이름 로그 금지) | Cloud Scheduler, Admin SDK |

- 함수는 `firebase-functions` v2(또는 최신 SDK) + TypeScript로 `functions/`에 두고, `firebase.json`에서 RTDB·Functions 에뮬레이터를 설정한다.
- **CORS**: 호출형 함수는 GitHub Pages 출처(`https://<계정>.github.io`)와 로컬 개발(`http://localhost:5173`, `http://127.0.0.1:4180`)만 허용한다.
- **에뮬레이터**: Auth(9099)·RTDB(9000)·Functions(5001)·UI(4000). E2E·규칙 테스트는 에뮬레이터만 사용한다.

---

## 5. 클라이언트 연동

### 5.1 모듈 경계

```text
src/realtime/
├── presence.ts            # PresenceAdapter·RoomBackend 인터페이스, LocalRoomAdapter
├── firebase-app.ts        # 설정 읽기(import.meta.env.VITE_FIREBASE_*), 앱 초기화, App Check
├── firebase-adapter.ts    # FirebaseRoomAdapter (app/auth/database/functions 동적 import)
├── rooms.ts               # 방 코드 정규화·URL ?room= 처리·방 상태 파생
└── qr.ts                  # qrcode 동적 import 래퍼
```

- `src/main.ts`와 `ui/*`는 **`firebase-*` 모듈을 직접 import하지 않는다.** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_FUNCTIONS_REGION`(기본 `asia-southeast1`)이 모두 있을 때만 `import('./realtime/firebase-adapter')`로 불러온다.
- Firebase SDK는 모듈형(v9+)만 사용하고 `firebase/app`, `firebase/auth`, `firebase/database`, `firebase/functions`, `firebase/app-check`만 가져온다. Firestore·Analytics·Messaging은 넣지 않는다.
- **번들 예산**: Firebase 청크는 지연 로드라 첫 로드 gzip 500KB 예산과 무관하다. 다만 2D/3D 진입 후 방 기능을 처음 열 때의 추가 전송량(gzip)을 별도 예산(예: 120KB 이하)으로 측정한다.

### 5.2 인터페이스(개념)

```ts
export type RoomSnapshot = {
  code: string;
  name: string;
  hostUid: string;
  locked: boolean;
  createdAt: number;
  lastSeenAt: number;
};

export type PresencePayload = {
  uid: string;
  nickname: string;
  avatarColor: string;
  lampColor: string;
  seatId: string;
  status: 'focusing' | 'break' | 'away';
  remainingSec: number;
  todayFocusMin: number;
  updatedAt: number;
};

export interface RoomBackend {
  readonly kind: 'local' | 'firebase';
  createRoom(name: string): Promise<RoomSnapshot>;
  joinRoom(code: string): Promise<RoomSnapshot>;
  leaveRoom(): Promise<void>;
  subscribeRoom(onRoom: (room: RoomSnapshot | null) => void): () => void;
  subscribePeers(onPeers: (peers: PresencePayload[]) => void): () => void;
  claimSeat(seatId: string): Promise<boolean>;
  updatePresence(patch: Partial<PresencePayload>): void;
  sendReaction(kind: 'focus' | 'break' | 'cheer'): void;
  onReaction(cb: (reaction: { uid: string; kind: string; at: number }) => void): () => void;
  setLocked(locked: boolean): Promise<void>;
  closeRoom(): Promise<void>;
  connectionState(): 'online' | 'offline' | 'reconnecting';
}
```

- **LocalRoomAdapter**: Phase 1과 오프라인에서 쓰는 기존 동작(연습 친구 6명, 타이머·기록은 로컬). 방 기능이 없는 것이 아니라 "실시간 없이 로컬에서 계속"을 보장한다.
- **FirebaseRoomAdapter**: 익명 로그인 → 방 구독 → presence/좌석/반응 처리. `onDisconnect().remove()`는 presence와 내 좌석에 등록하고, 정상 퇴장·좌석 이동 시 직접 해제한다.
- **좌석 이동**: 새 좌석 트랜잭션 성공 후 기존 좌석을 지우고 `onDisconnect`를 새 경로로 다시 등록한다. 실패하면 기존 좌석을 유지한다.
- **방 잠금**: 호스트가 `meta/locked`를 쓰면 모든 참여자의 `subscribeRoom`이 즉시 반영한다. 잠긴 뒤에는 새 입장만 막고 기존 참여자는 유지한다.
- **방 닫기**: 호스트가 `closeRoom` 호출 → 성공하면 참여자들의 `subscribeRoom`이 `null`을 받아 "방이 닫혔어요" 안내 후 로컬 모드로 전환한다.
- **오프라인 폴백**: `connectionState()`가 `offline`이면 배너 "연결이 끊겨 혼자 모드로 계속해요"를 띄우고 연습 친구를 다시 보여준다. 온라인 복귀 시 5초 간격으로 재연결을 시도하고, 방이 사라졌으면 로컬 모드로 남는다.

### 5.3 UI 변경 요약

| 화면 | 변경 |
| --- | --- |
| 온보딩(랜딩) | `방 만들기`(교사) · `방 코드로 입장`(학생) 버튼 추가. 방 이름 입력(2~30자). `?room=CODE`이면 코드 칸을 미리 채움 |
| 3D/2D 교실 | 상단에 방 이름·방 코드·참여 인원·오늘 함께 N분 표시. 다른 참여자 presence를 기존 아바타·라벨·2D 카드에 반영(실제 참여자 좌석에는 연습 친구가 사라짐). 반응 말풍선 3초 표시 |
| 좌석 선택 | 실제 참여자가 점유한 좌석은 비활성. 좌석 트랜잭션 실패 시 "다른 자리를 골라 주세요" 안내 후 좌석 선택으로 복귀 |
| 교사(방장) 모드 | 코드·QR 크게 보기(반 화면 크기), 참여 인원, 학급 전체 집중 시간 합계, `닉네임 익명 번호로 보기`(기본 꺼짐·로컬 매핑), `방 잠금`, `방 닫기`(2차 확인) |
| 설정 | 방 기능이 켜진 경우에만 "실시간 방" 항목과 현재 연결 상태 표시. 데이터 초기화는 기존처럼 로컬 기록·프로필만 삭제 |

- 익명 보기의 번호는 기기 로컬에서만 매핑하고 서버에 저장하지 않는다. 개인별 순위·개인별 시간 정렬은 만들지 않는다.
- QR에는 `${location.origin}${location.pathname}?room=CODE`를 담아 하위 경로(GitHub Pages) 배포에서도 동작하게 한다.

---

## 6. CSP·배포·비밀 정보

### 6.1 프로덕션 CSP 확장 (Phase 2 설정이 있을 때만)

현재 Phase 1 CSP는 `default-src 'self'`에 가깝다. Firebase가 켜진 빌드에서는 아래 출처만 추가한다(분석·광고·폰트 CDN 없음).

```text
script-src  'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/
frame-src   https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/
connect-src 'self'
            https://identitytoolkit.googleapis.com
            https://securetoken.googleapis.com
            https://firebaseinstallations.googleapis.com
            https://content-firebaseappcheck.googleapis.com
            https://*.firebasedatabase.app
            wss://*.firebasedatabase.app
            https://asia-southeast1-<project-id>.cloudfunctions.net
```

- App Check는 reCAPTCHA Enterprise(또는 v3) 웹 제공자를 사용하며, 로컬 개발·E2E는 디버그 토큰으로 우회한다.
- `vite.config.ts`의 CSP 플러그인이 `VITE_FIREBASE_*` 유무에 따라 Phase 1 CSP와 Phase 2 CSP를 선택한다. Phase 1 빌드에는 Firebase 출처가 한 줄도 들어가지 않는다.

### 6.2 Firebase 설정값과 배포

- Firebase 웹 설정값(`apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`)은 비밀 키는 아니지만 저장소 기본값으로 두지 않고 **GitHub Actions 변수/`VITE_FIREBASE_*` 환경 변수**로 주입한다. 로컬은 `.env.local`(커밋 금지) 또는 에뮬레이터 설정을 쓴다.
- Firebase Rules·Functions 배포는 별도 워크플로(`.github/workflows/deploy-firebase.yml`)로 분리한다.
  - `main` 푸시 중 `functions/**`·`database.rules.json`·`firebase.json`이 바뀔 때만 실행.
  - 인증은 GitHub OIDC + Workload Identity Federation(권장) 또는 서비스 계정 시크릿. 어떤 값도 저장소·문서·업데이트 내역에 적지 않는다.
  - 에뮬레이터 규칙 테스트(`npm run test:rules`)를 통과해야 배포한다.
- 프론트(GitHub Pages)와 백엔드(Firebase)는 서로 독립적으로 배포된다. GitHub Pages 빌드에 `VITE_FIREBASE_*` 변수가 없으면 Phase 1 모드로 배포되고 방 버튼이 보이지 않는다.

---

## 7. 단계별 구현 계획

| 단계 | 작업 | 파일/산출물 | 완료 확인 |
| --- | --- | --- | --- |
| F1. Firebase 기반 준비 (0.5일) | Firebase 프로젝트(개발·운영), Blaze + 예산 알림, Anonymous Auth, RTDB(`asia-southeast1`), App Check(reCAPTCHA, 모니터 모드), 에뮬레이터 설정 | `firebase.json`, `.firebaserc`, `functions/` 스캐폴드, `.env.example`, README 설정 절 | `firebase emulators:start`로 Auth·RTDB·Functions 기동 |
| F2. 규칙·함수 (1일) | `database.rules.json` 작성, `createRoom`·`closeRoom`·`cleanupRooms` 구현, 규칙 단위 테스트 | `database.rules.json`, `functions/src/index.ts`, `tests/rules/*.test.ts` | 규칙 테스트 전부 통과, 에뮬레이터에서 방 생성→만료 정리 확인 |
| F3. 클라이언트 어댑터 (1일) | 인터페이스·Local 어댑터·Firebase 어댑터(동적 import), 익명 로그인, presence·좌석 트랜잭션·반응·연결 상태, `?room=` 처리 | `src/realtime/*`, `src/app/selectors.ts` 확장, 단위 테스트(목 어댑터) | 설정 없으면 Phase 1과 동일, 설정 있으면 에뮬레이터에서 방 생성·입장 |
| F4. 방 UI·교사 모드 (1일) | 방 만들기/코드 입장 UI, 좌석 점유 표시·충돌 안내, 상단 방 정보, 반응 말풍선, 교사 화면(코드·QR·인원·합계·익명 보기·잠금·닫기) | `src/ui/room-dialogs.ts`, `src/ui/room-host.ts`, `src/realtime/qr.ts`, 스타일 | 교사 화면에서 참여 2명·합계 표시, 잠금·닫기 동작 |
| F5. 검증 (0.75일) | 에뮬레이터 + Playwright 2-컨텍스트(교사·학생) E2E: 입장·좌석 충돌·반응·잠금·닫기·오프라인 폴백. axe 검사. Firebase 청크 gzip 측정 | `tests/e2e/room.spec.ts`, `scripts/check-budget.mjs` 확장 | E2E 통과, 첫 로드 예산 유지, Firebase 청크 예산 이하 |
| F6. 배포·점검 (0.25일) | 운영 Firebase에 규칙·함수 배포, App Check 강제 전환, GitHub Pages에 `VITE_FIREBASE_*` 주입해 재배포, 2대 기기 수동 점검, 비용·로그 확인 | 배포 워크플로, `docs/UPDATELOG.md`, README 갱신 | 배포 URL에서 2대 기기 실시간 입장·좌석·반응·교사 화면 확인 |

**합계 약 3.5~4.5일** (기존 Supabase 2일 계획보다 규칙·함수·에뮬레이터 검증이 늘어난 만큼 +1.5~2.5일).

### 7.1 테스트 계획

- **규칙 테스트**(RTDB 에뮬레이터, `@firebase/rules-unit-testing`): 본인 presence만 쓰기, 남의 좌석 탈취 불가, 같은 좌석 동시 트랜잭션 1명 성공, 잠긴 방 새 presence 거절, 24명 초과 거절, 반응 종류·uid·시각 검증, 비호스트 `locked` 변경 거절.
- **함수 테스트**(Functions 에뮬레이터): `createRoom` 코드 형식·중복 재시도·이름 검증·UID별 생성 제한, `closeRoom` 호스트만 성공, `cleanupRooms` 10분·24시간·고아 좌석·오래된 반응 정리.
- **클라이언트 단위 테스트**: presence 보간(`remainingSec`), 10초 반응 제한, 연결 상태 전이, 오프라인 폴백, URL `?room=` 파싱.
- **E2E**(Playwright, 에뮬레이터 대상, 컨텍스트 2개): 교사 방 생성 → 학생 입장·좌석 선택 → 서로의 presence 확인 → 같은 좌석 동시 선택 1명 실패 안내 → 반응 3초 표시·10초 제한 → 잠금 후 새 학생 거절 → 방 닫기 후 학생 로컬 폴백 → 오프라인 폴백 후 타이머 계속.
- **수동 점검**: 실제 Android·iOS 기기 2대, 24명 동시 presence(스크립트 클라이언트), App Check 강제 후 정상 앱 동작, 예산 알림 수신, Firebase 콘솔 사용량.

---

## 8. 비용·운영·위험

| 항목 | 내용 | 대응 |
| --- | --- | --- |
| Blaze 요금제 | Cloud Functions·Cloud Scheduler는 Blaze 필요 | 예산 알림(월 상한) 설정, Functions 최소 인스턴스 0 유지, 예약 함수 1분 주기 유지 |
| RTDB 리전 | RTDB는 서울 리전이 없어 `asia-southeast1`(싱가포르) 사용 | presence는 소량 JSON이라 체감 지연 무시 가능. 함수도 같은 리전에 둠 |
| App Check | 적용 전에는 정상 클라이언트도 차단될 수 있음 | 모니터 모드로 시작 → 에뮬레이터·실기기 확인 → 강제 전환, 디버그 토큰은 개발·E2E에만 |
| 익명 UID 누적 | 익명 계정은 자동 삭제되지 않음 | 무료 한도(MAU) 내 소규모, 필요 시 `deleteAccount`/정리 스크립트. 개인정보 없음 |
| 방 생성 스팸 | 익명 인증만으로 반복 생성 가능 | App Check + `createRoom` UID별 10분 3회 제한 + `cleanupRooms` 즉시 정리, 비용 알림 |
| 클라이언트 신고 값 | `todayFocusMin`은 기기 신고 값이라 조작 가능 | 개인 순위 미제공·참고용 합계 명시. 필요 시 Phase 2.5에서 세션 완료 함수 검증 |
| 공용 기기 | 익명 UID·프로필이 같은 브라우저에 남음 | 기존 데이터 초기화 안내 유지, 방 퇴장 시 presence·좌석 즉시 삭제 |
| 학교 네트워크 차단 | Google/Firebase 도메인 차단 시 방 기능 불가 | 자동으로 로컬 모드 폴백 + 배너 안내(타이머·기록은 계속 동작) |
| CSP 확장 | GitHub Pages는 응답 헤더를 못 바꿈 | 메타 CSP를 Phase 2 설정 시에만 확장, 허용 출처 최소화 |

---

## 9. 이번 단계에서 하지 않는 것

- Firestore·Firebase Hosting·Analytics·Crashlytics·FCM 푸시·실명/계정 연동
- 좌석 예약 테이블의 영구 저장(좌석은 RTDB의 방 수명 동안만 유지)
- 신고·차단·강퇴·월간 요약 이미지·주간 목표 (설계 §11의 Phase 2.5 이후)
- Firebase 백엔드의 실제 구현·배포 — 이 문서는 계획이며, 구현은 F1~F6 순서로 진행한다.
