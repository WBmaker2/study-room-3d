import { currentGoal, type AppController } from '../app/controller';
import { buildSeatOccupants, type SeatOccupant } from '../app/selectors';
import { seatLabel } from '../domain/seats';
import { formatClock } from '../domain/timer';
import { h, icon, iconLabel } from './dom';
import type { IconName } from './icons';

export type GridViewHandle = {
  render(now?: number): void;
  tick(now?: number): void;
  showReaction(seatId: string, text: string): void;
  destroy(): void;
};

const STATUS_ICON: Record<SeatOccupant['status'], IconName> = {
  focusing: 'target',
  break: 'cup',
  away: 'moon',
  idle: 'clock',
};

type CardRefs = {
  root: HTMLElement;
  time: HTMLElement | null;
  signature: string;
};

function occupantSignature(
  seatId: string,
  occupant: SeatOccupant | undefined,
  isSeated: boolean,
): string {
  if (!occupant) return `empty:${seatId}:${isSeated ? 'seated' : 'noseat'}`;
  return [occupant.name, occupant.isMe ? 'me' : 'virtual', occupant.status, occupant.statusLabel].join('|');
}

export function mountGridView(container: HTMLElement, controller: AppController): GridViewHandle {
  const grid = h('div', { class: 'seat-grid', role: 'list', 'aria-label': '24개 자리 목록' });
  const goalEl = h('p', { class: 'grid-view__goal' });
  const view = h(
    'section',
    { class: 'grid-view', 'aria-labelledby': 'grid-title' },
    h(
      'div',
      { class: 'grid-view__head' },
      h('h2', { id: 'grid-title' }, '2D 교실 보기'),
      h(
        'p',
        {},
        '24개 자리를 카드로 보여줘요. 빈 자리 카드를 누르면 그 자리에 앉아요. Tab 키로 자리를 옮겨 다닐 수 있어요.',
      ),
      goalEl,
    ),
    grid,
  );
  container.replaceChildren(view);

  const cards = new Map<string, CardRefs>();
  const bubbleTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let destroyed = false;

  function buildCard(seatId: string, occupant: SeatOccupant | undefined, isSeated: boolean): CardRefs {
    const signature = occupantSignature(seatId, occupant, isSeated);
    const label = seatLabel(seatId);

    if (!occupant) {
      const sitBtn = h(
        'button',
        {
          type: 'button',
          class: 'seat-card__sit btn btn--outline btn--sm',
          'aria-label': `${label} 빈 자리 · 눌러서 앉기`,
        },
        iconLabel('plus', '빈 자리 · 눌러서 앉기'),
      );
      sitBtn.addEventListener('click', () => controller.chooseSeat(seatId));
      const root = h(
        'div',
        { class: 'seat-card seat-card--empty', role: 'listitem', 'data-seat': seatId },
        h('span', { class: 'seat-card__seat' }, label),
        sitBtn,
      );
      return { root, time: null, signature };
    }

    const remaining = occupant.remainingSec > 0 ? formatClock(occupant.remainingSec * 1000) : '';
    const time = h('span', { class: 'seat-card__time', 'data-time': seatId }, remaining);
    const badge = occupant.isMe ? '나' : '연습 친구';
    const root = h(
      'div',
      {
        class: `seat-card seat-card--${occupant.status}${occupant.isMe ? ' seat-card--me' : ''}${occupant.isVirtual ? ' seat-card--virtual' : ''}`,
        role: 'listitem',
        'data-seat': seatId,
      },
      h(
        'div',
        { class: 'seat-card__top' },
        h('span', { class: 'seat-card__seat' }, label),
        h('span', { class: `seat-card__badge${occupant.isMe ? ' seat-card__badge--me' : ''}` }, badge),
      ),
      h('div', { class: 'seat-card__name' }, occupant.name),
      h(
        'div',
        { class: 'seat-card__status' },
        icon(STATUS_ICON[occupant.status]),
        h('span', {}, occupant.statusLabel),
      ),
      time,
    );
    return { root, time, signature };
  }

  function sync(now: number, rebuildAll: boolean) {
    if (destroyed) return;
    const state = controller.store.getState();
    const occupants = buildSeatOccupants(state, now);
    const isSeated = Boolean(state.profile?.seatId);
    const order: string[] = [];
    for (let r = 0; r < 4; r += 1) for (let c = 0; c < 6; c += 1) order.push(`r${r}c${c}`);

    for (const seatId of order) {
      const occupant = occupants.get(seatId);
      const existing = cards.get(seatId);
      const signature = occupantSignature(seatId, occupant, isSeated);
      if (rebuildAll || !existing || existing.signature !== signature) {
        const next = buildCard(seatId, occupant, isSeated);
        if (existing) existing.root.replaceWith(next.root);
        else grid.append(next.root);
        cards.set(seatId, next);
      } else if (occupant && existing.time) {
        const remaining = occupant.remainingSec > 0 ? formatClock(occupant.remainingSec * 1000) : '';
        if (existing.time.textContent !== remaining) existing.time.textContent = remaining;
      }
    }
  }

  function render(now = Date.now()) {
    const state = controller.store.getState();
    const goal = currentGoal(state.goal, now);
    goalEl.textContent = goal ? `오늘의 목표 · ${goal.text}` : '오늘의 목표를 적어 칠판에 띄워 보세요.';
    goalEl.classList.toggle('grid-view__goal--empty', !goal);
    sync(now, true);
  }

  function tick(now = Date.now()) {
    sync(now, false);
  }

  render();

  return {
    render,
    tick,
    showReaction(seatId, text) {
      const refs = cards.get(seatId);
      if (!refs) return;
      const previous = bubbleTimers.get(seatId);
      if (previous !== undefined) clearTimeout(previous);
      refs.root.querySelector('.seat-card__bubble')?.remove();
      const bubble = h('span', { class: 'seat-card__bubble' }, text);
      refs.root.append(bubble);
      const timer = setTimeout(() => {
        bubble.remove();
        bubbleTimers.delete(seatId);
      }, 3000);
      bubbleTimers.set(seatId, timer);
    },
    destroy() {
      destroyed = true;
      for (const timer of bubbleTimers.values()) clearTimeout(timer);
      bubbleTimers.clear();
      container.replaceChildren();
    },
  };
}
