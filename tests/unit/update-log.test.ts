import { describe, expect, it } from 'vitest';
import { cleanInlineMarkdown, formatDateKo, parseUpdateLog } from '../../src/data/update-log';

const SAMPLE = `# 업데이트 내역

## 2026-12-24

- 새로운 기능을 추가했습니다.
  - 자세한 설명은 \`docs/PLAN.md\`에 있습니다.

## 2026-12-23

- 설계 문서를 작성했습니다.
- 구현 계획을 \`docs/IMPLEMENTATION_PLAN.md\`에 작성했습니다.
  - Phase 0~3 게이트를 정리했습니다.
`;

describe('update-log: 파싱', () => {
  it('날짜별 항목을 오래된 날짜부터 순서대로 반환한다', () => {
    const entries = parseUpdateLog(SAMPLE);
    expect(entries.map((e) => e.date)).toEqual(['2026-12-23', '2026-12-24']);
  });

  it('들여쓴 줄은 하위 항목으로 붙인다', () => {
    const entries = parseUpdateLog(SAMPLE);
    expect(entries[0]?.items).toHaveLength(2);
    expect(entries[0]?.items[0]).toEqual({ text: '설계 문서를 작성했습니다.', children: [] });
    expect(entries[0]?.items[1]?.children).toEqual(['Phase 0~3 게이트를 정리했습니다.']);
    expect(entries[1]?.items[0]?.children[0]).toBe('자세한 설명은 docs/PLAN.md에 있습니다.');
  });

  it('인라인 마크다운 기호를 벗긴다', () => {
    expect(cleanInlineMarkdown('**굵게**와 `코드`')).toBe('굵게와 코드');
  });

  it('항목이 없는 날짜는 버린다', () => {
    expect(parseUpdateLog('## 2026-01-01\n\n## 2026-01-02\n- 항목')).toEqual([
      { date: '2026-01-02', items: [{ text: '항목', children: [] }] },
    ]);
  });
});

describe('update-log: 날짜 표시', () => {
  it('한국어 날짜와 요일을 붙인다', () => {
    expect(formatDateKo('2026-12-23')).toBe('2026년 12월 23일 (수)');
  });
});
