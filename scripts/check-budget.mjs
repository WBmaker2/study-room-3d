// 빌드 산출물의 전송 예산을 검사한다: gzip 합계 500KB 이하, 사운드 원본 합계 500KB 이하.
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

let files;
try {
  files = walk(dist);
} catch {
  console.error('dist/가 없습니다. 먼저 npm run build를 실행하세요.');
  process.exit(1);
}

const KB = 1024;
const LIMIT_KB = 500;
let initialGzip = 0;
let jsGzip = 0;
const rows = [];
const fail = [];

for (const file of files) {
  const rel = relative(dist, file);
  const ext = extname(file);
  const size = statSync(file).size;
  const gz = rel.endsWith('.map') ? 0 : gzipSync(readFileSync(file)).length;
  if (ext === '.js' || ext === '.css' || ext === '.html' || ext === '.webmanifest') {
    initialGzip += gz;
    if (ext === '.js') jsGzip += gz;
    rows.push({ rel, raw: size, gz });
  }
}

rows.sort((a, b) => b.gz - a.gz);
console.log('앱 셸 + 3D(지연 포함) 산출물 (gzip):');
for (const row of rows.slice(0, 12)) {
  console.log(
    `  ${row.rel.padEnd(44)} ${(row.raw / KB).toFixed(1).padStart(8)} KB → ${(row.gz / KB).toFixed(1).padStart(7)} KB gz`,
  );
}
console.log(`  합계 gzip: ${(initialGzip / KB).toFixed(1)} KB (예산 ${LIMIT_KB} KB)`);
if (initialGzip > LIMIT_KB * KB) {
  fail.push(`전송량 초과: ${(initialGzip / KB).toFixed(1)} KB > ${LIMIT_KB} KB`);
}

const soundsDir = join(root, 'public', 'sounds');
let sounds = 0;
for (const name of readdirSync(soundsDir)) {
  if (name.endsWith('.mp3') || name.endsWith('.ogg')) sounds += statSync(join(soundsDir, name)).size;
}
console.log(`  사운드 원본 합계: ${(sounds / KB).toFixed(1)} KB (예산 ${LIMIT_KB} KB)`);
if (sounds > LIMIT_KB * KB) fail.push(`사운드 용량 초과: ${(sounds / KB).toFixed(1)} KB > ${LIMIT_KB} KB`);

const hasSceneChunk = files.some((f) => /scene-.*\.js$/.test(f));
const hasIndex = files.some((f) => f.endsWith('index.html'));
const hasSw = files.some((f) => f.endsWith('sw.js'));
const hasManifest = files.some((f) => f.endsWith('manifest.webmanifest'));
if (!hasIndex) fail.push('index.html 없음');
if (!hasSw) fail.push('sw.js 없음');
if (!hasManifest) fail.push('manifest.webmanifest 없음');
if (!hasSceneChunk) fail.push('3D 장면 청크(scene-*.js)가 분리되어 있지 않음');

if (fail.length > 0) {
  console.error('\n예산 검사 실패:');
  for (const f of fail) console.error('  - ' + f);
  process.exit(1);
}
console.log('\n예산 검사 통과');
