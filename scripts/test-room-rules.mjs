// Firebase Realtime Database 보안 규칙 검증 스크립트 (에뮬레이터 전용)
// 실행: JAVA_HOME=<jdk> firebase emulators:exec --only auth,database --project demo-mogaksil "node scripts/test-room-rules.mjs"
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInAnonymously,
  signInWithCredential,
} from 'firebase/auth';
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';

const DB_URL = 'https://demo-mogaksil-default-rtdb.firebaseio.com';
const ADMIN_EMAIL = 'admin@example.com';
const CODE = 'ABC234';
const hash = createHash('sha256').update(`mogaksil-room:${CODE}`).digest('hex');

async function makeUser(label, googleEmail = null) {
  const app = initializeApp(
    {
      apiKey: 'demo-api-key',
      authDomain: 'demo-mogaksil.firebaseapp.com',
      databaseURL: DB_URL,
      projectId: 'demo-mogaksil',
      appId: '1:1234567890:web:demo',
    },
    `rules-${label}-${randomUUID().slice(0, 8)}`,
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const credential = googleEmail
    ? await signInWithCredential(
        auth,
        GoogleAuthProvider.credential(
          JSON.stringify({
            sub: `google-${label}-${randomUUID().slice(0, 8)}`,
            email: googleEmail,
            email_verified: true,
            name: label,
          }),
        ),
      )
    : await signInAnonymously(auth);
  const db = getDatabase(app);
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('emulator connect timeout')), 10000);
    const unsub = onValue(ref(db, '.info/connected'), (snap) => {
      if (snap.val() === true) {
        clearTimeout(timer);
        unsub();
        resolve();
      }
    });
  });
  return { app, auth, db, uid: credential.user.uid };
}

function presence(uid, overrides = {}) {
  return {
    nickname: '초록고래',
    avatarColor: '#3b82f6',
    lampColor: '#fbbf24',
    accessory: 0,
    seatId: 'r0c2',
    status: 'focusing',
    paused: false,
    remainingSec: 1200,
    todayFocusMin: 25,
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function roomMeta(hostUid, name = '2학년 3반 자습실') {
  return {
    name,
    hostUid,
    locked: false,
    createdAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };
}

function teacherEntry(email) {
  return {
    email,
    active: true,
    addedAt: serverTimestamp(),
    addedBy: ADMIN_EMAIL,
  };
}

const results = { passed: 0, failed: 0 };

function withTimeout(promise, ms = 8000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

const watchdog = setTimeout(() => {
  console.error('WATCHDOG: 스크립트가 90초 안에 끝나지 않았습니다.');
  process.exit(2);
}, 90_000);

async function allows(name, promise) {
  try {
    await withTimeout(promise);
    results.passed += 1;
    console.log(`  ok   ${name}`);
  } catch (error) {
    results.failed += 1;
    console.error(`  FAIL ${name}: ${error?.code ?? error?.message ?? error}`);
  }
}

async function denies(name, promise) {
  try {
    await withTimeout(promise);
    results.failed += 1;
    console.error(`  FAIL ${name}: 허용되면 안 되는데 허용됨`);
  } catch {
    results.passed += 1;
    console.log(`  ok   denied: ${name}`);
  }
}

// 관리자 등록은 콘솔(에뮬레이터에서는 관리자 REST)로만 할 수 있다.
const seeded = await fetch('http://127.0.0.1:9000/admins.json?ns=demo-mogaksil-default-rtdb', {
  method: 'PUT',
  headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
  body: JSON.stringify({ [ADMIN_EMAIL.replaceAll('.', ',')]: true }),
});
assert.ok(seeded.ok, `관리자 등록 (${seeded.status})`);

const admin = await makeUser('admin', ADMIN_EMAIL);
const A = await makeUser('teacher-a', 'teacher.a@example.com');
const T2 = await makeUser('teacher-b', 'teacher.b@example.com');
const N = await makeUser('new-teacher', 'new.teacher@example.com');
const B = await makeUser('student-b');
const C = await makeUser('student-c');
const D = await makeUser('student-d');

const roomPath = `rooms/${hash}`;
const meta = ref(A.db, `${roomPath}/meta`);
const index = ref(A.db, `roomIndex/${hash}`);
const presB = ref(B.db, `${roomPath}/presence/${B.uid}`);
const presC = ref(C.db, `${roomPath}/presence/${C.uid}`);
const presD = ref(D.db, `${roomPath}/presence/${D.uid}`);
const seat = (db, id) => ref(db, `${roomPath}/seats/${id}`);
const reactions = ref(B.db, `${roomPath}/reactions`);

console.log('0) 관리자·교사 허용 목록');
await allows('관리자가 교사 A 등록(점이 여러 개인 이메일)', set(ref(admin.db, 'teachers/teacher,a@example,com'), teacherEntry('teacher.a@example.com')));
await allows('관리자가 교사 T2 등록', set(ref(admin.db, 'teachers/teacher,b@example,com'), teacherEntry('teacher.b@example.com')));
await denies('일반 교사 A가 다른 교사 등록 시도', set(ref(A.db, 'teachers/teacher,c@example,com'), teacherEntry('teacher.c@example.com')));
await denies('미승인 Google 사용자가 교사 등록 시도', set(ref(N.db, 'teachers/new,teacher@example,com'), teacherEntry('new.teacher@example.com')));
await denies('익명 사용자가 교사 등록 시도', set(ref(B.db, 'teachers/student@example,com'), teacherEntry('student@example.com')));
await denies('관리자가 이메일 형식이 아닌 키로 등록', set(ref(admin.db, 'teachers/not-an-email'), { ...teacherEntry('not-an-email'), email: 'not-an-email' }));
await denies('관리자가 대문자 이메일로 등록', set(ref(admin.db, 'teachers/upper@example,com'), teacherEntry('Upper@example.com')));
await denies('관리자가 키와 다른 이메일로 등록', set(ref(admin.db, 'teachers/teacher,d@example,com'), teacherEntry('teacher.e@example.com')));
await denies('일반 Google 사용자가 전체 교사 목록 읽기', get(ref(N.db, 'teachers')));
await denies('교사 A가 전체 교사 목록 읽기', get(ref(A.db, 'teachers')));
await allows('미승인 Google 사용자가 자기 등록 확인(없음)', get(ref(N.db, 'teachers/new,teacher@example,com')));
await denies('미승인 Google 사용자가 남의 등록 읽기', get(ref(N.db, 'teachers/teacher,a@example,com')));
await allows('교사 A가 자기 등록 읽기', get(ref(A.db, 'teachers/teacher,a@example,com')));
await allows('관리자가 전체 교사 목록 읽기', get(ref(admin.db, 'teachers')));
await allows('관리자가 잘못 등록된 교사 정리(삭제)', remove(ref(admin.db, 'teachers/upper@example,com')));

console.log('1) 방 생성과 메타데이터');
await allows('승인된 교사 A의 방 메타 생성', set(meta, roomMeta(A.uid)));
await allows('승인된 교사 A의 방 인덱스 생성', set(index, {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('이미 있는 방 코드에 학생 B가 메타 덮어쓰기', set(ref(B.db, `${roomPath}/meta`), roomMeta(B.uid, '침입 방')));
await denies('학생 B가 남의 방 인덱스 만들기', set(ref(B.db, `roomIndex/${hash}`), {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('미승인 Google 사용자가 새 방 메타 만들기', set(ref(N.db, `rooms/${'f'.repeat(64)}/meta`), roomMeta(N.uid, '미승인 방')));
await denies('미승인 Google 사용자가 새 방 인덱스 만들기', set(ref(N.db, `roomIndex/${'f'.repeat(64)}`), {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('익명 학생이 새 방 메타 만들기', set(ref(B.db, `rooms/${'a'.repeat(64)}/meta`), roomMeta(B.uid, '학생 방')));
await denies('익명 학생이 새 방 인덱스 만들기', set(ref(B.db, `roomIndex/${'a'.repeat(64)}`), {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await allows('승인된 교사 T2가 자기 방 만들기', set(ref(T2.db, `rooms/${'e'.repeat(64)}/meta`), roomMeta(T2.uid, 'T2의 방')));
await allows('승인된 교사 T2가 자기 방 인덱스 만들기', set(ref(T2.db, `roomIndex/${'e'.repeat(64)}`), {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await allows('승인된 교사 T2가 자기 방 닫기(인덱스)', remove(ref(T2.db, `roomIndex/${'e'.repeat(64)}`)));
await allows('승인된 교사 T2가 자기 방 닫기(루트)', remove(ref(T2.db, `rooms/${'e'.repeat(64)}`)));
await denies('다른 사람을 호스트로 속여 방 만들기', set(ref(T2.db, `rooms/${'f'.repeat(64)}/meta`), roomMeta(A.uid, '속임 방')));
await denies('B가 A의 방 이름 변경', update(ref(B.db, `${roomPath}/meta`), { name: '바뀐 이름' }));
await denies('다른 교사 T2가 A의 방 이름 변경', update(ref(T2.db, `${roomPath}/meta`), { name: 'T2가 바꾼 이름' }));
await denies('이름이 1자인 방 메타 생성', set(ref(A.db, `rooms/${'d'.repeat(64)}/meta`), roomMeta(A.uid, '가')));

console.log('2) 좌석 선점');
await allows('B가 r0c0 선점', set(seat(B.db, 'r0c0'), B.uid));
await denies('C가 이미 선점된 r0c0 덮어쓰기', set(seat(C.db, 'r0c0'), C.uid));
await denies('C가 남의 좌석 값 바꾸기', set(seat(C.db, 'r0c0'), C.uid));
await denies('잘못된 좌석 이름(r9c9)', set(seat(C.db, 'r9c9'), C.uid));
await allows('B가 자기 좌석 해제', remove(seat(B.db, 'r0c0')));
await allows('B가 r0c0 다시 선점', set(seat(B.db, 'r0c0'), B.uid));
await denies('C가 남의 좌석 해제 시도', remove(seat(C.db, 'r0c0')));

console.log('3) presence');
await allows('B가 자기 presence 작성', set(presB, presence(B.uid)));
await denies('C가 B의 presence 작성 시도', set(ref(C.db, `${roomPath}/presence/${B.uid}`), presence(B.uid)));
await denies('상태 값이 잘못된 presence', set(presB, presence(B.uid, { status: 'dancing' })));
await denies('남은 시간이 범위를 벗어난 presence', set(presB, presence(B.uid, { remainingSec: 9999 })));
await denies('paused 값이 불리언이 아닌 presence', set(presB, presence(B.uid, { paused: 'yes' })));
await allows('일시정지 상태(paused=true) presence', set(presB, presence(B.uid, { paused: true })));
await allows('paused=false presence로 복귀', set(presB, presence(B.uid, { paused: false })));
await allows('C가 자기 presence 작성', set(presC, presence(C.uid, { seatId: 'r0c3' })));
await denies('호스트 A가 아닌 B가 방 잠금 변경', update(ref(B.db, `${roomPath}/meta`), { locked: true }));
await allows('호스트 A가 방 잠금', update(ref(A.db, `${roomPath}/meta`), { locked: true }));
await allows('잠긴 방에서 기존 참여자 C의 상태 갱신', set(presC, presence(C.uid, { seatId: 'r0c3', status: 'break' })));
await denies('잠긴 방에서 새 참여자 D의 presence 생성', set(presD, presence(D.uid, { seatId: 'r0c4' })));
await allows('호스트 A는 잠긴 방에서도 입장 가능', set(ref(A.db, `${roomPath}/presence/${A.uid}`), presence(A.uid, { seatId: 'r0c5' })));
await allows('호스트 A가 방 잠금 해제', update(ref(A.db, `${roomPath}/meta`), { locked: false }));
await allows('잠금 해제 후 D 입장', set(presD, presence(D.uid, { seatId: 'r0c4' })));

console.log('4) 반응');
let reactionKey = null;
await allows('B가 응원 반응 보내기', push(reactions, { uid: B.uid, kind: 'cheer', createdAt: serverTimestamp() }).then((r) => { reactionKey = r.key; }));
await denies('허용되지 않은 반응 종류', push(reactions, { uid: B.uid, kind: 'dance', createdAt: serverTimestamp() }));
await denies('남의 uid로 반응 보내기', push(ref(C.db, `${roomPath}/reactions`), { uid: B.uid, kind: 'focus', createdAt: serverTimestamp() }));
await denies('방금 만든 반응을 남이 삭제', remove(ref(C.db, `${roomPath}/reactions/${reactionKey}`)));

console.log('5) 하트비트와 인덱스');
await allows('B가 방 lastSeenAt 갱신(참여자)', update(ref(B.db, `${roomPath}/meta`), { lastSeenAt: serverTimestamp() }));
await allows('B가 인덱스 lastSeenAt 갱신(참여자)', update(ref(B.db, `roomIndex/${hash}`), { lastSeenAt: serverTimestamp() }));
await allows('B가 자기 presence 삭제', remove(presB));
await denies('presence가 없는 B의 lastSeenAt 갱신', update(ref(B.db, `${roomPath}/meta`), { lastSeenAt: serverTimestamp() }));
await denies('presence가 없는 B의 인덱스 갱신', update(ref(B.db, `roomIndex/${hash}`), { lastSeenAt: serverTimestamp() }));
await allows('B 재입장', set(presB, presence(B.uid)));

console.log('6) 승인 요청과 승인 취소');
const reqN = ref(N.db, 'accessRequests/new,teacher@example,com');
await allows('미승인 Google N이 승인 요청 작성', set(reqN, {
  email: 'new.teacher@example.com',
  uid: N.uid,
  displayName: '새 선생님',
  requestedAt: serverTimestamp(),
}));
await denies('미승인 Google N이 남의 키로 승인 요청', set(ref(N.db, 'accessRequests/teacher,a@example,com'), {
  email: 'teacher.a@example.com',
  uid: N.uid,
  requestedAt: serverTimestamp(),
}));
await denies('미승인 Google N이 uid를 속여 승인 요청', set(reqN, {
  email: 'new.teacher@example.com',
  uid: A.uid,
  requestedAt: serverTimestamp(),
}));
await denies('익명 학생이 승인 요청 작성', set(ref(B.db, 'accessRequests/anon@example,com'), {
  email: 'anon@example.com',
  uid: B.uid,
  requestedAt: serverTimestamp(),
}));
await denies('교사 A가 전체 승인 요청 읽기', get(ref(A.db, 'accessRequests')));
await allows('미승인 N이 자기 승인 요청 읽기', get(reqN));
await denies('미승인 N이 남의 승인 요청 읽기', get(ref(N.db, 'accessRequests/teacher,a@example,com')));
await allows('관리자가 승인 요청 목록 읽기', get(ref(admin.db, 'accessRequests')));
await denies('교사 A가 남의 승인 요청 삭제', remove(ref(A.db, 'accessRequests/new,teacher@example,com')));
await allows('관리자가 승인 요청 삭제', remove(ref(admin.db, 'accessRequests/new,teacher@example,com')));
await allows('관리자가 미승인 N을 교사로 등록', set(ref(admin.db, 'teachers/new,teacher@example,com'), teacherEntry('new.teacher@example.com')));
await allows('승인된 N이 새 방 메타 생성', set(ref(N.db, `rooms/${'c'.repeat(64)}/meta`), roomMeta(N.uid, '승인된 방')));
await allows('승인된 N이 자기 방 삭제', remove(ref(N.db, `rooms/${'c'.repeat(64)}`)));
await allows('관리자가 N 승인 취소', remove(ref(admin.db, 'teachers/new,teacher@example,com')));
await denies('승인 취소된 N이 새 방 메타 생성', set(ref(N.db, `rooms/${'b'.repeat(64)}/meta`), roomMeta(N.uid, '취소 후 방')));
await denies('승인 취소된 N이 방 인덱스 생성', set(ref(N.db, `roomIndex/${'b'.repeat(64)}`), {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));

console.log('7) 방 닫기');
await denies('참여자 C가 방 루트 삭제', remove(ref(C.db, roomPath)));
await denies('참여자 C가 인덱스 삭제', remove(ref(C.db, `roomIndex/${hash}`)));
await allows('호스트 A가 인덱스 삭제', remove(ref(A.db, `roomIndex/${hash}`)));
await allows('호스트 A가 방 루트 삭제', remove(ref(A.db, roomPath)));

for (const user of [admin, A, T2, N, B, C, D]) {
  try {
    await deleteApp(user.app);
  } catch {
    // ignore
  }
}

clearTimeout(watchdog);
console.log(`\n규칙 테스트 결과: ${results.passed} 통과, ${results.failed} 실패`);
// Realtime Database 연결이 열린 채 남아 프로세스가 끝나지 않으므로 결과를 남기고 종료한다.
process.exit(results.failed > 0 ? 1 : 0);
