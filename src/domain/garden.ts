import type { Garden, Session } from './types';

export const MIN_PER_STAGE = 25;
export const PLANT_MAX_STAGE = 5;
export const FLOWER_MIN_MINUTES = MIN_PER_STAGE * PLANT_MAX_STAGE; // 125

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

export function gardensEqual(a: Garden, b: Garden): boolean {
  return a.totalFocusMin === b.totalFocusMin && a.blocksCompleted === b.blocksCompleted;
}
