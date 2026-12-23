import { describe, expect, it } from 'vitest';
import {
  booksOnDesk,
  fruitCount,
  gardenLabel,
  hasFlower,
  plantStage,
  MAX_FRUITS,
  MAX_VISIBLE_BOOKS,
} from '../../src/domain/garden';
import { breakGuideAt, BREAK_GUIDES, breakGuideFor } from '../../src/domain/break-guide';

describe('garden v2: 열매와 책', () => {
  it('열매는 꽃이 핀 125분 뒤부터 50분마다 최대 3개다', () => {
    expect(fruitCount(124)).toBe(0);
    expect(fruitCount(125)).toBe(0);
    expect(fruitCount(174)).toBe(0);
    expect(fruitCount(175)).toBe(1);
    expect(fruitCount(225)).toBe(2);
    expect(fruitCount(275)).toBe(3);
    expect(fruitCount(9999)).toBe(MAX_FRUITS);
  });

  it('음수·NaN 총 집중 분은 열매 0개다', () => {
    expect(fruitCount(-100)).toBe(0);
    expect(fruitCount(Number.NaN)).toBe(0);
  });

  it('완료 블록마다 책 1권, 화면에는 최대 8권까지 보인다', () => {
    expect(booksOnDesk(0)).toBe(0);
    expect(booksOnDesk(-3)).toBe(0);
    expect(booksOnDesk(2)).toBe(2);
    expect(booksOnDesk(30)).toBe(MAX_VISIBLE_BOOKS);
  });

  it('gardenLabel은 단계·꽃·열매를 짧게 설명한다', () => {
    expect(gardenLabel(0)).toBe('화분 0단계');
    expect(gardenLabel(75)).toBe('화분 3단계');
    expect(gardenLabel(125)).toBe('화분 5단계 · 꽃');
    expect(gardenLabel(175)).toBe('화분 5단계 · 꽃 · 열매 1개');
    expect(hasFlower(175)).toBe(true);
    expect(plantStage(175)).toBe(5);
  });
});

describe('break-guide: 휴식 가이드', () => {
  it('같은 1분 안의 휴식 시작 시각에는 같은 가이드를 돌려준다', () => {
    const base = 60_000 * 100;
    expect(breakGuideFor(base)).toBe(breakGuideFor(base + 30_000));
    expect(BREAK_GUIDES).toContain(breakGuideFor(base));
  });

  it('1분마다 다음 가이드로 넘어가고 목록을 순환한다', () => {
    const base = 60_000 * 100;
    const first = breakGuideFor(base);
    const second = breakGuideFor(base + 60_000);
    expect(second).not.toBe(first);
    expect(breakGuideAt(base, BREAK_GUIDES.length)).toBe(first);
  });
});
