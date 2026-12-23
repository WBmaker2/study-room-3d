// Firebase Realtime Database 보안 규칙 검증 스크립트 (에뮬레이터 전용)
// 실행: JAVA_HOME=<jdk> firebase emulators:exec --only auth,database --project demo-mogaksil "node scripts/test-room-rules.mjs"
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import {
  connectDatabaseEmulator,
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
const CODE = 'ABC234';
const hash = createHash('sha256').update(`mogaksil-room:${CODE}`).digest('hex');

async function makeUser(label) {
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
  const credential = await signInAnonymously(auth);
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
    remainingSec: 1200,
    todayFocusMin: 25,
    updatedAt: serverTimestamp(),
    ...overrides,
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
  console.error('WATCHDOG: 스크립트가 60초 안에 끝나지 않았습니다.');
  process.exit(2);
}, 60_000);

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

const A = await makeUser('host');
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

console.log('1) 방 생성과 메타데이터');
await allows('호스트 A의 방 메타 생성', set(meta, {
  name: '2학년 3반 자습실',
  hostUid: A.uid,
  locked: false,
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await allows('호스트 A의 방 인덱스 생성', set(index, {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('이미 있는 방 코드에 B가 메타 덮어쓰기', set(ref(B.db, `${roomPath}/meta`), {
  name: '침입 방',
  hostUid: B.uid,
  locked: false,
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('B가 남의 방 인덱스 만들기', set(ref(B.db, `roomIndex/${hash}`), {
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('다른 사람을 호스트로 속여 방 만들기', set(ref(B.db, `rooms/${'f'.repeat(64)}/meta`), {
  name: '속임 방',
  hostUid: A.uid,
  locked: false,
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await allows('B가 자기 이름으로 새 방 만들기', set(ref(B.db, `rooms/${'e'.repeat(64)}/meta`), {
  name: 'B의 방',
  hostUid: B.uid,
  locked: false,
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));
await denies('B의 방 이름 변경(기존 방)', update(ref(B.db, `${roomPath}/meta`), { name: '바뀐 이름' }));
await denies('이름이 1자인 방 메타 생성', set(ref(A.db, `rooms/${'d'.repeat(64)}/meta`), {
  name: '가',
  hostUid: A.uid,
  locked: false,
  createdAt: serverTimestamp(),
  lastSeenAt: serverTimestamp(),
}));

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
await allows('C가 자기 presence 작성', set(presC, presence(C.uid, { seatId: 'r0c3' })));
await denies('A가 아닌 B가 방 잠금 변경', update(ref(B.db, `${roomPath}/meta`), { locked: true }));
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

console.log('6) 방 닫기');
await denies('참여자 C가 방 루트 삭제', remove(ref(C.db, roomPath)));
await denies('참여자 C가 인덱스 삭제', remove(ref(C.db, `roomIndex/${hash}`)));
await allows('호스트 A가 인덱스 삭제', remove(ref(A.db, `roomIndex/${hash}`)));
await allows('호스트 A가 방 루트 삭제', remove(ref(A.db, roomPath)));

for (const user of [A, B, C, D]) {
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
