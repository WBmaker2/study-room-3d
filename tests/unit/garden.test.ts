import { describe, expect, it } from 'vitest';
import { hasFlower, plantStage, recomputeGarden } from '../../src/domain/garden';
import type { Session } from '../../src/domain/types';

function session(focusMin: number, completed = true, id = `${focusMin}-${completed}`): Session {
  return {
    id,
    date: '2026-12-23',
    startedAt: 0,
    endedAt: 1,
    plannedMin: 25,
    focusMin,
    completed,
    mode: 'focus',
  };
}

describe('garden: 화분 단계', () => {
  it('24분은 0단계, 25분은 1단계다', () => {
    expect(plantStage(24)).toBe(0);
    expect(plantStage(25)).toBe(1);
  });

  it('단계는 25분마다 오르고 5단계에서 멈춘다', () => {
    expect(plantStage(49)).toBe(1);
    expect(plantStage(50)).toBe(2);
    expect(plantStage(124)).toBe(4);
    expect(plantStage(125)).toBe(5);
    expect(plantStage(999)).toBe(5);
  });

  it('음수·0·NaN은 0단계다', () => {
    expect(plantStage(-10)).toBe(0);
    expect(plantStage(0)).toBe(0);
    expect(plantStage(Number.NaN)).toBe(0);
  });

  it('꽃은 125분 이상일 때만 한 송이 핀다', () => {
    expect(hasFlower(124)).toBe(false);
    expect(hasFlower(125)).toBe(true);
    expect(hasFlower(Number.NaN)).toBe(false);
    expect(hasFlower(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('garden: 세션에서 재계산', () => {
  it('완료+미완료 종료 세션의 focusMin을 모두 합하고 블록은 완료만 센다', () => {
    const garden = recomputeGarden([
      session(25, true, 'a'),
      session(25, true, 'b'),
      session(15, false, 'c'),
    ]);
    expect(garden).toEqual({ totalFocusMin: 65, blocksCompleted: 2 });
    expect(plantStage(garden.totalFocusMin)).toBe(2);
  });

  it('빈 목록은 0이다', () => {
    expect(recomputeGarden([])).toEqual({ totalFocusMin: 0, blocksCompleted: 0 });
  });

  it('음수나 잘못된 focusMin은 합계에서 무시한다', () => {
    expect(recomputeGarden([session(-5, true, 'a'), session(25, true, 'b')]).totalFocusMin).toBe(25);
  });
});
