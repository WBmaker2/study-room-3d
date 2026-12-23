export const ROWS = 4;
export const COLS = 6;
export const SEAT_COUNT = ROWS * COLS;

export function seatIdOf(row: number, col: number): string {
  return `r${row}c${col}`;
}

export function allSeatIds(): string[] {
  const ids: string[] = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) ids.push(seatIdOf(r, c));
  }
  return ids;
}

export function isValidSeatId(id: unknown): id is string {
  return typeof id === 'string' && /^r[0-3]c[0-5]$/.test(id);
}

export function seatRow(id: string): number {
  return Number(id.slice(1, 2));
}

export function seatCol(id: string): number {
  return Number(id.slice(3, 4));
}

export function seatLabel(id: string): string {
  return `${seatRow(id) + 1}행 ${seatCol(id) + 1}열`;
}

/** FNV-1a + fmix32 — 가상 친구 좌석 배정을 날짜별로 고정하기 위한 결정적 해시 */
function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/**
 * 빈 좌석 중 count곳을 결정적으로 고른다.
 * 날짜 키와 좌석 id를 해시해 정렬하므로 하루 동안은 좌석이 바뀌지 않는다.
 */
export function pickVirtualSeatIds(
  dateKey: string,
  mySeatId: string | null,
  occupied: Iterable<string>,
  count: number,
): string[] {
  const taken = new Set<string>(occupied);
  if (mySeatId) taken.add(mySeatId);
  return allSeatIds()
    .filter((id) => !taken.has(id))
    .map((id) => ({ id, key: hashString(`${dateKey}:${id}`) }))
    .sort((a, b) => a.key - b.key || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, count))
    .map((entry) => entry.id);
}
