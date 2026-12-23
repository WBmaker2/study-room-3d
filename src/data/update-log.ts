import type { UpdateEntry, UpdateItem } from '../domain/types';

const DATE_HEADING = /^##\s+(\d{4}-\d{2}-\d{2})\s*$/;
const TOP_ITEM = /^-\s+(.+)$/;
const SUB_ITEM = /^\s{2,}-\s+(.+)$/;

/** 인라인 마크다운(굵게·코드)을 화면에 보여줄 일반 텍스트로 바꾼다. */
export function cleanInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
}

/**
 * docs/UPDATELOG.md를 파싱해 오래된 날짜 → 최신 날짜 순으로 반환한다.
 * `## YYYY-MM-DD`가 날짜, `- `가 항목, 들여쓴 `- `가 하위 항목이다.
 */
export function parseUpdateLog(markdown: string): UpdateEntry[] {
  const entries: UpdateEntry[] = [];
  let current: UpdateEntry | null = null;
  let currentItem: UpdateItem | null = null;

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '');
    const heading = DATE_HEADING.exec(line);
    if (heading?.[1]) {
      current = { date: heading[1], items: [] };
      currentItem = null;
      entries.push(current);
      continue;
    }
    if (!current) continue;

    const sub = SUB_ITEM.exec(line);
    if (sub?.[1] && currentItem) {
      currentItem.children.push(cleanInlineMarkdown(sub[1]));
      continue;
    }
    const item = TOP_ITEM.exec(line);
    if (item?.[1]) {
      currentItem = { text: cleanInlineMarkdown(item[1]), children: [] };
      current.items.push(currentItem);
      continue;
    }
    if (/^##\s+/.test(line)) {
      current = null;
      currentItem = null;
    }
  }

  return entries
    .filter((entry) => entry.items.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** "2026-12-23" → "2026년 12월 23일 (수)" */
export function formatDateKo(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return date;
  const weekday = WEEKDAY_KO[new Date(y, m - 1, d, 12).getDay()] ?? '';
  return `${y}년 ${m}월 ${d}일 (${weekday})`;
}
