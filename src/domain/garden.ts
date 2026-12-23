import type { Garden, Session } from './types';

export const MIN_PER_STAGE = 25;
export const PLANT_MAX_STAGE = 5;
export const FLOWER_MIN_MINUTES = MIN_PER_STAGE * PLANT_MAX_STAGE; // 125
export const FRUIT_STEP_MIN = 50;
export const MAX_FRUITS = 3;
export const MAX_VISIBLE_BOOKS = 8;

/** 총 집중 분에서 화분 잎 단계(0~5)를 계산한다. 음수·NaN은 0. */
export function plantStage(totalFocusMin: number): number {
  if (!Number.isFinite(totalFocusMin) || totalFocusMin <= 0) return 0;
  return Math.min(PLANT_MAX_STAGE, Math.floor(totalFocusMin / MIN_PER_STAGE));
}

/** 5단계(125분) 이상이면 꽃 1송이 */
export function hasFlower(totalFocusMin: number): boolean {
  if (!Number.isFinite(totalFocusMin)) return false;
  return totalFocusMin >= FLOWER_MIN_MINUTES;
}

/** 세션이 원천: 완료+미완료 종료 세션의 focusMin 합과 완료 블록 수 */
export function recomputeGarden(sessions: readonly Session[]): Garden {
  let totalFocusMin = 0;
  let blocksCompleted = 0;
  for (const s of sessions) {
    if (Number.isFinite(s.focusMin) && s.focusMin > 0) totalFocusMin += s.focusMin;
    if (s.completed) blocksCompleted += 1;
  }
  return { totalFocusMin, blocksCompleted };
}

/** 꽃이 핀 뒤 50분마다 열매 1개, 최대 3개 (125분=0, 175분=1, 225분=2, 275분 이상=3) */
export function fruitCount(totalFocusMin: number): number {
  if (!Number.isFinite(totalFocusMin) || totalFocusMin <= FLOWER_MIN_MINUTES) return 0;
  return Math.min(MAX_FRUITS, Math.floor((totalFocusMin - FLOWER_MIN_MINUTES) / FRUIT_STEP_MIN));
}

/** 완료 블록마다 책 1권, 책상 위에는 최대 8권까지 보인다. */
export function booksOnDesk(blocksCompleted: number): number {
  if (!Number.isFinite(blocksCompleted) || blocksCompleted <= 0) return 0;
  return Math.min(MAX_VISIBLE_BOOKS, Math.floor(blocksCompleted));
}

/** 화분 칩·기록·발표 모드에 쓰는 짧은 설명 */
export function gardenLabel(totalFocusMin: number): string {
  const stage = plantStage(totalFocusMin);
  let label = `화분 ${stage}단계`;
  if (hasFlower(totalFocusMin)) label += ' · 꽃';
  const fruits = fruitCount(totalFocusMin);
  if (fruits > 0) label += ` · 열매 ${fruits}개`;
  return label;
}

export function gardensEqual(a: Garden, b: Garden): boolean {
  return a.totalFocusMin === b.totalFocusMin && a.blocksCompleted === b.blocksCompleted;
}
