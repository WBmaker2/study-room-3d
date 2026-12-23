export const BREAK_GUIDES = [
  '눈을 20초 동안 먼 곳에 두고 천천히 깜빡여 주세요.',
  '어깨를 천천히 뒤로 돌리고 목을 가볍게 움직여요.',
  '물 한 잔을 마시고 손목을 풀어 주세요.',
  '자리에서 일어나 허리를 펴고 숨을 깊게 쉬어요.',
  '책상 위를 잠깐 정리하고 다음 블록을 준비해요.',
] as const;

export const BREAK_TIP_COUNT = BREAK_GUIDES.length;

function pick(seed: number): string {
  const i = ((Math.trunc(seed) % BREAK_TIP_COUNT) + BREAK_TIP_COUNT) % BREAK_TIP_COUNT;
  return BREAK_GUIDES[i] ?? BREAK_GUIDES[0];
}

/** 휴식 시작 시각으로 휴식 가이드 한 줄을 고른다 */
export function breakGuideFor(now: number): string {
  return pick(Math.floor(now / 60_000));
}

/** 완료 안내 등에서 시간과 함께 고르는 가이드 */
export function breakGuideAt(now: number, index = 0): string {
  return pick(Math.floor(now / 60_000) + index);
}
