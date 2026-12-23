# 모각실 (MogakSil) — 3D 우리 반 자습실 설계 문서

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 0.1 (초안) |
| 작성일 | 2026-12-23 |
| 앱 유형 | 정적 3D 웹 앱(PWA) + 선택적 실시간 확장 (Phase 1 정적 / Phase 2 실시간) |
| 대상 사용자 | 초등 고학년~고등학생, 자습·독서실을 운영하는 교사 |
| 한 줄 소개 | 3D 교실에 아바타로 앉아 타이머로 공부하고, 함께 있는 동료·가상 친구와 집중 시간을 조용히 쌓는 자습실 |

> 2026-12-23 결정: Phase 2 실시간 백엔드는 Supabase 대신 **Firebase**로 구현한다. 자세한 계획은 [`docs/FIREBASE_BACKEND_PLAN.md`](../FIREBASE_BACKEND_PLAN.md)를 따르며, 이 문서 §6.3의 Supabase 표는 Firebase 계획으로 대체되었다.

---

## 1. 개요

### 1.1 목적

- 혼자 공부하기 어려운 학생에게 **"같이 있는데 조용한" 동행감**을 제공한다.
- 25분 집중·5분 휴식 루틴을 3D 책상·타이머·성장하는 화분으로 시각화한다.
- 교사는 방 코드 하나로 학급 자습실을 열어 주고, 학생 개인정보 없이 전체 분위기와 누적 시간만 본다.
- 국내 웹앱 스토어 와플에서 검증된 "3D 함께 있는 공간"(온라인 독서실·온라인 야자·불멍카페)을 교실 자습에 맞게 좁힌다.

### 1.2 핵심 원칙

1. **조용한 동행**: 자유 채팅·음성·화상은 넣지 않는다. 내 상태(집중/휴식/자리 비움)와 사전에 정한 반응 3종만 공유한다.
2. **가입 없는 시작**: 닉네임과 아바타 색만 고르면 바로 시작한다. 실명·이메일·전화번호·위치·학교명을 받지 않는다.
3. **로컬 우선**: Phase 1은 서버 없이 완전히 동작한다. Phase 2 실시간 기능은 선택 사항이며, 연결이 끊겨도 1인 모드로 계속 공부할 수 있다.
4. **낮은 사양**: 저면적 3D(Three.js)와 2D 그리드 보기를 같은 기능으로 제공한다. WebGL을 못 쓰는 기기는 자동으로 2D로 전환한다.
5. **정직한 시간**: 타이머는 `setInterval` 횟수가 아니라 `Date.now()` 기준 종료 시각으로 계산해 탭이 백그라운드에 있어도 정확히 맞춘다.

### 1.3 대상 사용자 시나리오

- **중학생 A (혼자 공부)**: 방학 중 브라우저를 열어 3D 자습실에 입장한다. 가상 친구 6명이 각자 공부하는 책상에 앉아 있고, A는 25분 타이머를 2번 완료해 화분 잎을 2단계 키운다.
- **고등학생 B (친구와 자습)**: 시험 기간, 친구 4명과 방 코드를 공유해 같은 3D 교실에 앉는다. 서로 말을 걸지 않고 "집중 중" 표시와 남은 시간만 본다.
- **담임교사 C (야자 운영)**: 야자 시작 전 방을 만들고 코드와 QR을 칠판에 띄운다. 학생들이 들어오면 참여 인원과 학급 전체 누적 집중 시간만 확인한다. 개인별 순위는 제공하지 않는다.

### 1.4 용어

- **모각**: 모여서 각자 공부하기.
- **블록**: 한 번의 집중 세션(기본 25분).
- **세션**: 시작 시각·종료 시각·계획 시간·실제 집중 시간을 가진 기록 1개.
- **가상 친구**: Phase 1에서 빈 자리에 앉아 함께 공부하는 것처럼 보이는 연습용 동료. 화면에 "연습 친구"로 표시한다.

---

## 2. 목표

| 단계 | 목표 | 확인 방법 |
| --- | --- | --- |
| 입문 | 아바타를 만들고 3D 교실에 앉아 25분 타이머를 1회 완료한다 | 온보딩 → 타이머 완료 → 오늘 기록 1회 |
| 습관 | 하루 2블록 이상, 주간 그래프와 연속 일수(streak)를 확인한다 | 최근 7일 막대 그래프에 막대 2개 이상 |
| 사회적 | Phase 2에서 방 코드로 친구와 같은 방에 들어가 서로의 상태를 확인한다 | 참여자 2명 이상, 같은 책상 목록에 표시 |
| 교사 | 방을 만들고 QR을 보여주며 학급 누적 시간을 확인한다 | 교사 화면에 참여 인원·전체 집중 시간 표시 |

**비목표(만들지 않음)**

- 자유 채팅, 댓글, 음성 대화, 화상, 실명 기반 랭킹
- 성적·과목·학습 내용 관리, 카메라 감시
- 계정·로그인·친구 목록

---

## 3. 기능 요구사항

### 3.1 MVP (Phase 1 — 정적 웹 앱)

- [ ] **온보딩**: 닉네임(2~10자, 앞뒤 공백 제거, 금칙어·중복 기호 검사), 아바타 색 8종, 램프 색 4종, 좌석 선택(빈 자리 클릭 또는 자동 배정)
- [ ] **3D 교실**: 24개 책상(4행×6열), 창문·칠판·시계, 내 아바타와 책상. 제한된 카메라 회전(좌우 ±40°, 상하 20~60°)과 줌(1~2.2배), 시점 초기화
- [ ] **2D 보기**: 24개 좌석을 격자 카드로 보여주는 접근 가능한 대체 화면. 타이머·상태·오늘 기록은 3D와 동일하게 동작
- [ ] **가상 친구**: 빈 자리 중 6곳에 "연습 친구" 배치. 각자 상태(집중/휴식)와 남은 시간이 실제 시간 기준으로 순환. 화면에 `연습 친구` 배지 표시
- [ ] **타이머**: 25분·50분 프리셋과 5~90분 사용자 설정, 시작/일시정지/계속/종료, 5분·10분 휴식, 완료 시 짧은 차임(Web Audio), 탭 제목에 남은 시간 표시
- [ ] **세션 기록**: 완료 블록 수, 실제 집중 분, 날짜별 합계, 최근 7일 막대 그래프, 연속 일수(streak)
- [ ] **책상 성장**: 완료한 블록 1회당 화분 잎 1단계(0~5단계), 5단계 후 꽃 1송이. 내 책상에만 반영
- [ ] **사운드**: 빗소리·도서관·모닥불·무음 선택. 기본 무음, 볼륨 저장. 사운드 파일은 첫 재생 시 지연 로드
- [ ] **설정**: 기본 타이머 길이, 사운드, 모션 줄이기, 3D/2D 전환, 데이터 초기화(2차 확인)
- [ ] **PWA**: 첫 방문 후 오프라인에서 다시 열어도 Phase 1 기능 전체 동작

### 3.2 확장 (Phase 2 — 선택적 실시간)

- [ ] **방 만들기/참여**: 6자리 대문자+숫자 코드(혼동 문자 O/0/I/1 제외), 방 이름(예: "2학년 3반 시험기간 자습실"), 최대 24명
- [ ] **실시간 presence**: 닉네임·아바타 색·좌석·상태(집중/휴식/자리 비움)·남은 시간을 익명 presence로 공유
- [ ] **좌석 동기화**: 빈 자리 클릭 입장, 이미 앉은 자리는 선택 불가. 24명이 차면 입장 버튼 비활성
- [ ] **사전 정의 반응**: `집중 시작(✋)` `휴식(☕)` `응원(👏)` 3종만. 1인당 10초에 1회 제한, 누적 표시 없음
- [ ] **교사(방장) 모드**: 코드·QR 크게 보기, 참여 인원, 학급 전체 집중 시간 합계, 방 잠금, 닉네임 가림(익명 번호로 보기)
- [ ] **방 자동 만료**: 마지막 접속자가 나간 뒤 10분이 지나면 방이 자동으로 닫힌다. 서버에 편지·채팅·개인 기록은 저장하지 않는다

### 3.3 비기능 요구사항

| 항목 | 목표 |
| --- | --- |
| 첫 화면 로드 | 4G 기준 3초 이내, 초기 전송량(gzip) 500KB 이하. Three.js 포함, 사운드는 지연 로드 |
| 3D 성능 | 중급 모바일에서 평균 30fps 이상. 60프레임 평균이 28ms를 넘으면 해상도·그림자를 자동 하향 |
| 오프라인 | Phase 1 기능 100% 동작(PWA 캐시). Phase 2는 연결이 끊기면 로컬 모드로 자동 전환 |
| 브라우저 | 최신 Chrome/Edge/Safari/Firefox, iOS/Android. WebGL 미지원 시 2D 모드 자동 진입 |
| 접근성 | WCAG 2.1 AA 목표, §8 참고 |
| 개인정보 | 계정·실명·이메일·위치 수집 없음. Phase 2도 닉네임과 presence만 사용 |

---

## 4. 서비스 설계

### 4.1 핵심 루프

```
[온보딩/입장] → [3D 교실 착석] → [집중 시작]
       ↑                              ↓
 [기록·화분 확인] ← [세션 종료] ← [집중 ↔ 휴식]
```

1. 처음 온 학생은 닉네임과 아바타 색을 고르고 빈 책상을 클릭한다.
2. 타이머를 시작하면 아바타 위에 "집중 중" 표시와 남은 시간이 뜬다.
3. 타이머가 끝나면 완료 차임과 함께 세션이 기록되고 화분이 1단계 자란다.
4. 휴식 타이머를 마치거나 "여기까지"를 누르면 오늘 기록과 최근 7일 그래프로 돌아간다.

### 4.2 타이머 상태 기계

```
idle ──시작──▶ focusing ──일시정지──▶ paused ──계속──▶ focusing
  ▲                │                                     │
  │                └─종료(수동)──▶ 기록 저장 ◀──완료──┘
  │                                   │
  └────────────── 휴식 ◀──▶ break ───┘
```

- 상태는 `idle | focusing | paused | break | breakPaused` 5가지.
- **일시정지**하면 `remainingMs = endsAt - Date.now()`를 저장하고 상태를 `paused`로 바꾼다. 다시 시작하면 `endsAt = Date.now() + remainingMs`.
- **완료 판정**은 `Date.now() >= endsAt`일 때 한 번만 실행한다. 탭이 백그라운드라 타이머 콜백이 늦게 와도 완료 시각은 `endsAt`으로 기록한다.
- **수동 종료** 시 계획 시간의 50% 이상 집중했으면 `completed: false`로 실제 시간만 기록하고, 50% 미만이면 기록하지 않는다(확인 모달에서 선택).
- 탭을 닫으면 진행 중 세션은 `active`에 남지만, 다시 열었을 때 `endsAt`이 이미 지났으면 "공부를 마쳤어요"로 복구 완료 처리한다(최대 24시간 이내만).

### 4.3 가상 친구 규칙 (Phase 1)

- 6명의 연습 친구는 하루 중 실제 시각을 기준으로 50분 주기(25분 집중 → 5분 휴식 → …)를 순환한다.
- 이름은 "연습 친구 1~6"처럼 번호로만 표시하고, 화면 상단에 `지금 보이는 친구는 연습용이에요` 안내 문구를 고정한다.
- Phase 2에서 실제 참여자가 들어오면 그 자리의 가상 친구는 사라진다. 실제 참여자가 0명이면 다시 가상 친구가 보인다.

### 4.4 성장·기록 규칙

- `총 집중 분 = 완료 세션의 actualFocusMin 합 + 미완료 종료 세션의 actualFocusMin 합`.
- 화분 단계 = `floor(총 집중 분 / 25)`를 0~5로 자른 값. 5단계 이상이면 꽃 1송이.
- 연속 일수(streak): 기기에 저장된 **로컬 날짜** 기준으로 하루에 완료 블록이 1개 이상 있으면 그날을 카운트한다. 오늘 아직 없어도 어제까지 이어졌으면 `어제까지 N일`로 표시하고 오늘 블록을 완료하면 N+1이 된다.
- 날짜 경계는 로컬 자정. 기기 시간을 바꾸면 기록이 달라질 수 있음을 설정 화면에 안내한다.

### 4.5 사운드 규칙

- 완료 차임은 Web Audio API의 오실레이터로 즉석 생성(에셋 없음).
- 배경 소리는 4개(무음·빗소리·도서관·모닥불)이며 각 20~30초 루프를 96kbps OGG/MP3(총 500KB 이하)로 번들한다. 첫 선택 시 로드한다.
- `prefers-reduced-motion`은 모션만 줄이고 소리는 사용자가 직접 켜야 재생한다.
- 탭이 백그라운드로 가면 배경음은 자동 일시정지한다.

### 4.6 Phase 2 실시간 규칙

- 입장 시 브라우저마다 랜덤 `clientId`(UUID)를 만들어 `sessionStorage`에만 보관한다. 계정과 연결하지 않는다.
- 방 채널은 Supabase Realtime presence를 사용한다. presence payload 예:

```json
{
  "clientId": "8f1c…",
  "nickname": "초록고래",
  "avatarColor": "#3b82f6",
  "lampColor": "#fbbf24",
  "seatId": "r2c4",
  "status": "focusing",
  "remainingSec": 842,
  "isHost": false
}
```

- 좌석 충돌은 입장 시점의 presence 목록으로 검사하고, 2명이 동시에 같은 자리를 고르면 서버가 아니라 **먼저 도착한 presence**를 기준으로 뒤에 온 사람에게 "다른 자리를 골라 주세요"를 띄운다. 충돌이 잦으면 Phase 2.5에서 좌석 예약 테이블을 도입한다.
- 방장(교사)은 방을 만들 때 만든 랜덤 `hostToken`을 브라우저에 보관하고, 잠금·닉네임 가림·방 닫기는 host가 presence broadcast로 알린다.
- 방 코드는 Supabase `rooms` 테이블에서 조회한다. 방 삭제는 마지막 접속 후 10분(클라이언트 타이머 + 주기 정리 함수).

---

## 5. 화면 설계

### 5.1 온보딩

```
┌────────────────────────────────────┐
│  모각실 · 3D 우리 반 자습실          │
│  닉네임 [ 초록고래        ] (2~10자) │
│  아바타 색  ● ● ● ● ● ● ● ●         │
│  램프 색    ● ● ● ●                 │
│  [3D로 시작]  [2D로 시작]            │
│  "실명·학교명은 넣지 않아요"          │
└────────────────────────────────────┘
```

### 5.2 3D 교실 (메인)

```
┌──────────────────────────────────────────────┐
│ 모각실  방: 우리 반 자습실  [방 코드 7K2M9Q]  │
│ 참여 5명 · 오늘 함께 6시간 12분        [설정]  │
├──────────────────────────────────────────────┤
│                                              │
│      [창문]                        [시계]     │
│   ┌─────┐ ┌─────┐ ┌─────┐   ← 책상 4×6       │
│   │ 나  │ │친구1│ │ 빈  │                    │
│   │집중 │ │휴식 │ │     │   [칠판: 오늘 목표]  │
│   └─────┘ └─────┘ └─────┘                    │
│                                              │
├──────────────────────────────────────────────┤
│  ◉ 24:37 남음   [일시정지] [여기까지]  [2D]   │
│  ♪ 무음 ▾  🪴 3단계  🔥 4일 연속              │
└──────────────────────────────────────────────┘
```

- 내 책상에는 이름표·램프·화분이 표시된다. 다른 책상은 아바타 실루엣과 상태 아이콘만 보인다.
- 타이머가 0이 되면 화면 가운데 "25분 집중 완료! 5분 쉴까요?" 카드와 `[휴식 시작] [바로 기록 보기]` 버튼.
- 자리 비움 상태는 60초간 입력이 없거나 탭이 백그라운드로 갔을 때 자동 표시(Phase 2).

### 5.3 2D 보기

```
┌──────────────────────────────────────────────┐
│ 모각실 (2D 보기)        남은 시간 24:37        │
│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐          │
│ │ 나   │ │연습1 │ │ 빈   │ │연습2 │          │
│ │집중  │ │휴식  │ │      │ │집중  │          │
│ └──────┘ └──────┘ └──────┘ └──────┘          │
│ [일시정지] [여기까지] [3D로 보기]              │
└──────────────────────────────────────────────┘
```

### 5.4 기록·성장

```
┌──────────────────────────────────────┐
│ 오늘의 집중       50분 · 2블록        │
│ 🔥 연속 4일        🪴 화분 3단계       │
│ 최근 7일                              │
│ 월 ███  화 █  수 ████  목 ██  금 ███  │
│ 최근 세션                              │
│ · 오늘 20:10~20:35  25분 완료         │
│ · 오늘 19:30~19:55  25분 완료         │
└──────────────────────────────────────┘
```

### 5.5 교사 방 화면 (Phase 2)

- 방 코드와 QR을 화면 절반 크기로 표시.
- `참여 18명 · 오늘 함께 7시간 20분`만 크게 표시.
- `[닉네임 익명 번호로 보기]` `[방 잠금]` `[방 닫기]` 버튼. 개인별 집중 시간 순위는 제공하지 않는다.

---

## 6. 데이터 모델

### 6.1 저장 키 (`localStorage`, 네임스페이스 `mogaksil:v1`)

```ts
type Profile = {
  nickname: string;
  avatarColor: string;   // "#rrggbb"
  lampColor: string;     // "#rrggbb"
  seatId: string | null; // "r0c0" ~ "r3c5"
  viewMode: "3d" | "2d";
};

type TimerSettings = {
  focusMin: number;      // 5~90, 기본 25
  breakMin: number;      // 1~30, 기본 5
  longBreakMin: number;  // 기본 10
  soundId: "none" | "rain" | "library" | "fire";
  volume: number;        // 0~1
  reducedMotion: boolean;
};

type Session = {
  id: string;
  date: string;          // YYYY-MM-DD (local)
  startedAt: number;     // epoch ms
  endedAt: number;
  plannedMin: number;
  focusMin: number;      // 실제 집중 분(내림)
  completed: boolean;
  mode: "focus";
};

type ActiveTimer = {
  state: "focusing" | "paused" | "break" | "breakPaused";
  startedAt: number;       // 현재 구간 시작 시각
  firstStartedAt: number;  // 세션 최초 시작 시각(일시정지와 무관)
  endsAt: number | null;   // paused일 때 null
  remainingMs: number | null;
  accumulatedMs: number;   // 이전 구간에서 이미 집중한 시간(일시정지 누적)
  plannedMin: number;
};

type Garden = { totalFocusMin: number; blocksCompleted: number };
```

- 키 목록: `mogaksil:v1:profile`, `:settings`, `:sessions`, `:active`, `:garden`.
- `sessions`는 최대 500개(약 1년치) 저장 후 오래된 것부터 정리한다.

### 6.2 세션 기록 예시

```json
{
  "id": "s_20261223_2010",
  "date": "2026-12-23",
  "startedAt": 1798024200000,
  "endedAt": 1798025700000,
  "plannedMin": 25,
  "focusMin": 25,
  "completed": true,
  "mode": "focus"
}
```

### 6.3 Phase 2 방 데이터 (Supabase)

```sql
create table public.rooms (
  code text primary key,
  name text not null check (char_length(name) between 2 and 30),
  host_token_hash text not null,
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- 방 코드는 24시간 뒤 자동 삭제(클라이언트 정리 + pg_cron)
-- 좌석·상태·남은 시간은 presence로만 흐르며 DB에 저장하지 않는다.
```

- RLS: `rooms`는 `select`/`insert` 허용, `update`는 host_token_hash를 검증하는 RPC로만 가능. service_role 키는 절대 클라이언트에 넣지 않는다.
- 방 코드는 영문 대문자+숫자 6자리에서 `O, 0, I, 1`을 제외해 32^6≈10억 가지.

---

## 7. 기술 아키텍처

### 7.1 스택

- **Vite + TypeScript**, DOM UI는 외부 프레임워크 없이 Vanilla TS + CSS
- **Three.js** (3D 씬), **Vitest** (단위 테스트), **Playwright** (E2E)
- **PWA**: `vite-plugin-pwa` 또는 수동 서비스 워커. Phase 1은 자산을 모두 로컬 캐시
- **Phase 2 선택**: `@supabase/supabase-js` (Realtime presence + rooms 테이블)
- 상태 관리는 의존성 없는 작은 커스텀 스토어(구독 방식)와 순수 도메인 함수로 나눈다

### 7.2 파일 구조

```
study-room-3d/
├── index.html
├── package.json
├── vite.config.ts
├── public/
│   ├── icons/                  # PWA 아이콘
│   └── sounds/                 # rain / library / fire (지연 로드)
├── src/
│   ├── main.ts
│   ├── app/
│   │   ├── store.ts            # 전역 상태 + 구독
│   │   └── bootstrap.ts        # 저장 데이터 복구, 활성 타이머 점검
│   ├── domain/
│   │   ├── timer.ts            # 상태 기계, timestamp 계산 (순수 함수)
│   │   ├── sessions.ts         # 기록 병합, 일별 합계, streak
│   │   ├── garden.ts           # 화분 단계 계산
│   │   └── types.ts
│   ├── scene/
│   │   ├── room.ts             # 교실·책상·창문·칠판 생성
│   │   ├── avatars.ts          # 아바타·연습 친구 표시
│   │   ├── camera.ts           # 궤도 제한, 시점 초기화
│   │   └── quality.ts          # FPS 측정·자동 품질 하향
│   ├── audio/engine.ts         # 차임(오실레이터) + 배경음 루프
│   ├── ui/
│   │   ├── onboarding.ts
│   │   ├── hud.ts
│   │   ├── grid-view.ts        # 2D 보기
│   │   ├── stats.ts
│   │   └── settings.ts
│   ├── data/virtual-peers.ts   # 연습 친구 이름·상태 순환
│   ├── realtime/
│   │   ├── presence.ts         # Phase 2 어댑터(presence 구독·발행)
│   │   └── rooms.ts            # 방 생성·조회·잠금 RPC
│   └── styles/main.css
├── tests/
│   ├── unit/timer.test.ts
│   ├── unit/sessions.test.ts
│   ├── unit/garden.test.ts
│   └── e2e/study-room.spec.ts
└── docs/
    ├── design/study-room-3d.md
    └── UPDATELOG.md
```

### 7.3 타이머 핵심 로직

```ts
// domain/timer.ts (개념 코드)
export function startFocus(now: number, plannedMin: number): ActiveTimer {
  return {
    state: "focusing",
    startedAt: now,
    firstStartedAt: now,
    endsAt: now + plannedMin * 60_000,
    remainingMs: null,
    accumulatedMs: 0,
    plannedMin,
  };
}

export function pause(t: ActiveTimer, now: number): ActiveTimer {
  if ((t.state !== "focusing" && t.state !== "break") || t.endsAt == null) return t;
  const nextState = t.state === "focusing" ? "paused" : "breakPaused";
  return {
    ...t,
    state: nextState,
    accumulatedMs: t.accumulatedMs + Math.max(0, now - t.startedAt),
    remainingMs: Math.max(0, t.endsAt - now),
    endsAt: null,
  };
}

export function resume(t: ActiveTimer, now: number): ActiveTimer {
  if ((t.state !== "paused" && t.state !== "breakPaused") || t.remainingMs == null) return t;
  const nextState = t.state === "paused" ? "focusing" : "break";
  return { ...t, state: nextState, startedAt: now, endsAt: now + t.remainingMs, remainingMs: null };
}

export function finishIfDue(t: ActiveTimer, now: number): Session | null {
  if (t.state !== "focusing" || t.endsAt == null || now < t.endsAt) return null;
  const focusMs = t.accumulatedMs + (t.endsAt - t.startedAt);
  return {
    id: `s_${t.startedAt}_${t.plannedMin}`,
    date: localDate(t.endsAt),
    startedAt: t.firstStartedAt,
    endedAt: t.endsAt,
    plannedMin: t.plannedMin,
    focusMin: Math.floor(focusMs / 60_000),
    completed: true,
    mode: "focus",
  };
}
```

- UI 갱신은 250ms 간격으로 하되, 매 틱마다 `endsAt - Date.now()`를 다시 계산한다.
- `visibilitychange`에서 화면이 다시 보일 때 즉시 `finishIfDue`를 호출한다.
- 종료 시각은 `Date.now()`가 아니라 `endsAt`으로 저장해 백그라운드 지연을 보정한다.

### 7.4 3D 렌더링·품질 규칙

- 외부 3D 모델·텍스처를 쓰지 않고 박스·원기둥·평면 등 기본 도형으로 저면적 교실을 만든다.
- 책상 24개·아바타 24개는 인스턴스 메시 또는 공유 지오메트리/머티리얼을 재사용한다.
- 그림자는 기본 끄기(책상 아래 원형 그림자 평면으로 대체), 품질 하향 시 DPR을 1.0까지 낮춘다.
- 평균 프레임 시간이 60프레임 연속 28ms 초과하면 DPR 0.25씩 하향, 2회 하향 후에도 초과하면 "2D 보기로 전환할까요?" 안내.
- `prefers-reduced-motion`이면 아바타 둥실거림·카메라 이징·화분 성장 애니메이션을 끈다.
- WebGL 컨텍스트 생성 실패 또는 `webglcontextlost` 시 2D 보기로 자동 전환하고 이유를 표시한다.

### 7.5 Phase 2 실시간 어댑터

```ts
export interface PresenceAdapter {
  joinRoom(code: string, me: PresencePayload): Promise<void>;
  leaveRoom(): Promise<void>;
  update(patch: Partial<PresencePayload>): void;
  subscribe(onPeers: (peers: PresencePayload[]) => void): () => void;
  sendReaction(kind: "focus" | "break" | "cheer"): void;
}
```

- `LocalPresenceAdapter`: Phase 1/오프라인에서 가상 친구를 반환.
- `SupabasePresenceAdapter`: Phase 2에서 실제 채널을 구독. 환경 변수 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 없으면 자동으로 Local 어댑터를 쓴다.
- 채널 이름은 `room:{code}`, presence 키는 `clientId`. 브라우저가 탭을 닫으면 Supabase가 자동으로 presence를 제거한다.
- 반응 이벤트는 broadcast로 보내고 3초 뒤 사라지는 작은 말풍선으로만 표시한다.

### 7.6 보안·개인정보·운영

- Phase 1은 네트워크 요청이 0건(첫 로드 이후). 외부 분석·광고·폰트 CDN을 넣지 않는다.
- 닉네임은 2~10자, 제어문자 제거, 금칙어 소규모 목록 차단, HTML은 항상 `textContent`로만 렌더한다.
- Phase 2는 Supabase anon 키만 사용하고 RLS를 켠다. service_role 키·비밀번호·개인정보를 저장하지 않는다.
- 방 이름·닉네임은 30일 이상 로그를 남기지 않는다. rooms는 24시간 후 삭제한다.
- CSP 예: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self'; connect-src 'self' https://<supabase-host>; font-src 'self'`.
- Phase 2 배포 전에 Supabase Realtime 권한·테이블 RLS·rate limit을 점검한다.

---

## 8. 접근성

- [ ] 2D 보기에서 3D와 같은 모든 기능(입장, 타이머, 기록, 설정)을 제공한다.
- [ ] 온보딩·모달은 키보드만으로 완료 가능하고, 열리면 포커스를 가두고 닫으면 원래 버튼으로 돌린다.
- [ ] 타이머 상태는 `aria-live="polite"`로 5분 전·1분 전·완료 시점에만 알린다(매초 읽지 않음).
- [ ] 책상 목록은 2D 보기에서 `role="list"`와 각 좌석의 상태 텍스트(예: "연습 친구 1, 휴식 중")를 제공한다.
- [ ] 색만으로 상태를 구분하지 않는다(아이콘+텍스트 병행).
- [ ] 모든 버튼·입력에 눈에 보이는 포커스 링, 최소 44×44px 터치 영역.
- [ ] `prefers-reduced-motion`에서 카메라 이동·아바타 애니메이션·화분 성장 효과 제거.
- [ ] 200% 확대에서도 타이머·시작/정지 버튼이 잘리지 않는다.
- [ ] 사운드는 기본 꺼짐이며, 소리 없이도 모든 기능을 사용할 수 있다.

---

## 9. 테스트 계획

### 9.1 단위 테스트 (`vitest`)

| 대상 | 케이스 |
| --- | --- |
| `timer` | 시작→완료, 일시정지→계속, 백그라운드 지연 후 완료 시 `endedAt`이 `endsAt`과 같음, 수동 종료 50% 기준, 중복 완료 방지 |
| `sessions` | 날짜별 합계, 최근 7일 빈 날 0 채우기, streak(오늘 없음/어제까지/오늘 포함), 500개 초과 정리 |
| `garden` | 24분=0단계, 25분=1단계, 125분 이상=5단계+꽃, 음수 방어 |
| 닉네임 검증 | 1자/11자 거부, 앞뒤 공백 제거, 제어문자 제거, 금칙어 거부 |
| 저장 복구 | `active`가 과거 `endsAt`이면 완료 세션 1개로 복구, 24시간 초과 시 폐기 |
| 품질 규칙 | 연속 느린 프레임 카운트, DPR 하한 1.0, WebGL 실패 시 2D 플래그 |

### 9.2 E2E (`playwright`)

- [ ] 온보딩에서 닉네임·색을 고르고 3D 교실에 입장한다.
- [ ] 가짜 시계로 25분을 진행해 완료 차임·세션 기록·화분 1단계를 확인한다.
- [ ] 새로고침 후 기록·프로필이 유지된다.
- [ ] 2D 보기로 전환해 타이머 시작/정지와 기록 확인이 된다.
- [ ] WebGL을 비활성화한 브라우저에서 자동으로 2D 보기와 안내 문구가 나온다.
- [ ] 오프라인 전환 후 새로고침해도 Phase 1 화면이 열린다.
- [ ] 키보드 Tab/Enter만으로 온보딩→타이머 시작→일시정지가 된다.
- [ ] `prefers-reduced-motion`에서 아바타 애니메이션 클래스가 적용되지 않는다.

### 9.3 수동 점검

- [ ] 중급 안드로이드폰에서 3D 화면 30fps 이상, 발열·메모리 누수 확인.
- [ ] 방 코드 2개 기기 실시간 입장·좌석 충돌·새로고침·탭 종료 동작.
- [ ] 24명 동시 presence에서 화면이 과도하게 느려지지 않는다.
- [ ] 닉네임에 HTML/스크립트를 넣어도 텍스트로만 표시된다.

---

## 10. 마일스톤

| Phase | 내용 | 완료 기준 |
| --- | --- | --- |
| 0 | Vite·TS·Three.js 스캐폴드, 24책상 교실 씬 프로토타입 | 책상·아바타 1개·카메라 회전이 60fps에 가깝게 동작 |
| 1 | 온보딩, 타이머 상태 기계, 연습 친구, 기록·화분, 2D 보기, 사운드, PWA | 새로고침·오프라인에서도 기록 유지, E2E 통과 |
| 2 | Supabase 방 생성·presence·좌석 동기화·교사 모드·반응 | 2대 이상 기기에서 같은 방·좌석·상태 동기화 |
| 3 | 품질 자동 하향, 접근성 점검, 성능 튜닝, GitHub Pages 배포 | Lighthouse 접근성 90+, 모바일 30fps, 배포 URL |

### 예상 공수

- Phase 0: 0.5일
- Phase 1: 2~3일
- Phase 2: 2일
- Phase 3: 0.5~1일

---

## 11. 향후 확장

- 주간 목표 설정("이번 주 10블록")과 학급 전체 목표 달성도
- 방별 공부 주제 태그(수학·영어·독서) — 자유 텍스트가 아닌 사전 정의 태그만
- 집중 소리 추가(백색소음·카페)와 타이머 종료 음성 안내(선택)
- 오프라인 방 코드 없는 "혼자 방" 커스터마이징(책상 배치·소품)
- Phase 2.5: 좌석 예약 테이블 도입, 신고·차단·방장 강퇴 기능(닉네임 악용 대비)
- 담임용 월간 요약 이미지(PNG) — 개인 순위 없이 학급 누적만

---

## 12. 참고

- 와플 웹앱 목록·12월 3주 리포트: 3D 모임 공간 36개, 온라인 독서실(최근 7일 69회 열림), 온라인 야자(50회) — 2026-12-23 확인
- vibehong.shop 224개 앱 점검: 실시간 3D 함께 공부하는 방·타이머 앱 없음
- 관련 설계 문서: `docs/vibe-coding-app-ideas-2026-12-23.md` 1번 아이디어
