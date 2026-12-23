import { ICONS, type IconName } from './icons';

type AttrValue = string | number | boolean | undefined | null;
type Child = Node | string | null | undefined | false;

/** 안전한 DOM 생성 헬퍼: 문자열 자식은 항상 텍스트 노드로 들어간다. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = String(value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(child));
  }
  return node;
}

/** 정적 아이콘 SVG를 span 안에 넣는다 (외부 입력을 넣지 않는다). */
export function icon(name: IconName): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = ICONS[name];
  return span;
}

/** 버튼 안에 아이콘 + 텍스트 라벨을 넣는다. */
export function iconLabel(name: IconName, label: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  frag.append(icon(name), h('span', { class: 'btn__label' }, label));
  return frag;
}

export function clear(node: Element): void {
  node.replaceChildren();
}

/** "12분 30초" / "25분" 형태의 한국어 소요 시간 */
export function formatDurationKo(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}초`;
  if (s === 0) return `${m}분`;
  return `${m}분 ${s}초`;
}

/** 초 단위 남은 시간을 mm:ss로 */
export function formatSec(sec: number): string {
  const total = Math.max(0, Math.ceil(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 클립보드 API 실패 시 아래 폴백
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** epoch ms → "오늘 20:10" 같은 날짜 라벨 */
export function relativeDateLabel(date: string, now: number): string {
  const d = new Date(now);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  if (date === today) return '오늘';
  if (date === yesterday) return '어제';
  const [, m, day] = date.split('-').map(Number);
  return `${m}월 ${day}일`;
}
