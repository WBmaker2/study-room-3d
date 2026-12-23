import type { AppController } from '../app/controller';
import { currentGoal } from '../app/controller';
import { breakGuideFor } from '../domain/break-guide';
import { gardenLabel } from '../domain/garden';
import {
  calcStreak,
  calcWeeklyStreak,
  daySummary,
  streakLabel,
  weeklyStats,
  weeklyStreakLabel,
} from '../domain/sessions';
import { formatClock, localDate, remainingMs } from '../domain/timer';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';

/** 교실 프로젝터·칠판에 띄우는 큰 화면. 타이머·오늘 목표·요약을 크게 보여준다. */
export function openProjectorDialog(controller: AppController): void {
  const dialog = createDialog('modal--projector');
  dialog.setAttribute('aria-labelledby', 'projector-title');

  const stateLabel = h('p', { class: 'projector__eyebrow' }, '오늘도 조용히, 같이 공부해요');
  const clock = h('div', { class: 'projector__clock', 'aria-label': '남은 시간 또는 준비 시간' }, '25:00');
  const goalEl = h('p', { class: 'projector__goal' }, '');
  const todayEl = h('strong', {}, '0분 · 0블록');
  const weekEl = h('strong', {}, '0 / 10블록');
  const weekSub = h('span', { class: 'projector__stat-sub' }, '');
  const weekFill = h('div', { class: 'projector__bar-fill' });
  const weekBar = h(
    'div',
    {
      class: 'projector__bar',
      role: 'progressbar',
      'aria-label': '이번 주 목표 달성률',
      'aria-valuemin': '0',
      'aria-valuemax': '10',
      'aria-valuenow': '0',
    },
    weekFill,
  );
  const plantEl = h('strong', {}, '화분 0단계');
  const streakEl = h('strong', {}, '0일 연속');
  const guideEl = h('p', { class: 'projector__guide', hidden: true });
  const roomEl = h('p', { class: 'projector__room', hidden: true });

  const stat = (label: string, value: HTMLElement, extra?: HTMLElement) =>
    h('div', { class: 'projector__stat' }, h('span', { class: 'projector__stat-label' }, label), value, extra);

  const fullBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('screen', '전체 화면'),
  );
  fullBtn.addEventListener('click', () => {
    const target = dialog as HTMLDialogElement & { requestFullscreen?: () => Promise<void> };
    try {
      void target.requestFullscreen?.().catch(() => undefined);
    } catch {
      // 전체 화면을 지원하지 않아도 대화상자로 충분하다
    }
  });
  const closeBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary btn--sm' },
    iconLabel('close', '닫기'),
  );
  closeBtn.addEventListener('click', () => {
    if (document.fullscreenElement === dialog) {
      void document.exitFullscreen?.().catch(() => undefined);
    }
    dialog.close();
  });

  dialog.append(
    h(
      'div',
      { class: 'projector' },
      h(
        'div',
        { class: 'projector__top' },
        h(
          'div',
          { class: 'projector__brand' },
          h('span', { class: 'brand-mark brand-mark--sm', 'aria-hidden': 'true' }, icon('sprout')),
          h(
            'div',
            {},
            h('h2', { id: 'projector-title' }, '모각실'),
            h('p', {}, '우리 반 자습실 · 발표 모드'),
          ),
        ),
        h('div', { class: 'projector__actions' }, fullBtn, closeBtn),
      ),
      h(
        'div',
        { class: 'projector__body' },
        stateLabel,
        clock,
        goalEl,
        roomEl,
        h(
          'div',
          { class: 'projector__stats' },
          stat('오늘의 집중', todayEl),
          stat('이번 주 목표', weekEl, h('div', {}, weekBar, weekSub)),
          stat('내 화분', plantEl),
          stat('연속 일수', streakEl),
        ),
        guideEl,
        h('p', { class: 'projector__note' }, '지금 보이는 친구는 연습용이에요 · 조용히 각자 공부해요'),
      ),
    ),
  );

  let lastState = '';
  const update = () => {
    const now = Date.now();
    const state = controller.store.getState();
    const active = state.active;
    let label = '오늘도 조용히, 같이 공부해요';
    let clockText = `${String(state.settings.focusMin).padStart(2, '0')}:00`;
    let guide = '';
    if (active) {
      clockText = formatClock(remainingMs(active, now));
      if (active.state === 'focusing') label = '집중 중';
      else if (active.state === 'paused') label = '잠깐 멈춤 — 이어서 해요';
      else if (active.state === 'break') {
        label = `${active.plannedMin}분 휴식 중`;
        guide = breakGuideFor(active.firstStartedAt);
      } else {
        label = '휴식이 멈춰 있어요';
        guide = breakGuideFor(active.firstStartedAt);
      }
    }
    const stateKey = active?.state ?? 'idle';
    if (stateKey !== lastState) {
      lastState = stateKey;
      stateLabel.textContent = label;
      dialog.dataset.state = stateKey;
    } else if (active && label !== stateLabel.textContent) {
      stateLabel.textContent = label;
    }
    if (clock.textContent !== clockText) clock.textContent = clockText;

    const goal = currentGoal(state.goal, now);
    const goalText = goal ? `“${goal.text}”` : '오늘의 목표를 적어 보세요';
    if (goalEl.textContent !== goalText) {
      goalEl.textContent = goalText;
      goalEl.classList.toggle('projector__goal--empty', !goal);
    }

    const room = state.room;
    roomEl.hidden = !room;
    if (room) {
      const roomText = `방 ${room.meta.name} · 코드 ${room.code} · 함께 ${room.peers.length + 1}명${room.meta.locked ? ' · 잠김' : ''}`;
      if (roomEl.textContent !== roomText) roomEl.textContent = roomText;
    }

    const today = daySummary(state.sessions, localDate(now));
    const todayText = `${today.focusMin}분 · ${today.blocks}블록`;
    if (todayEl.textContent !== todayText) todayEl.textContent = todayText;

    const week = weeklyStats(state.sessions, now, state.settings.weeklyGoalBlocks);
    const weekText = `${week.blocks} / ${week.goalBlocks}블록`;
    if (weekEl.textContent !== weekText) weekEl.textContent = weekText;
    const pct = Math.min(100, Math.round((week.blocks / week.goalBlocks) * 100));
    weekFill.style.width = `${pct}%`;
    weekBar.setAttribute('aria-valuenow', String(week.blocks));
    weekBar.setAttribute('aria-valuemax', String(week.goalBlocks));
    const streak = calcWeeklyStreak(state.sessions, now, state.settings.weeklyGoalBlocks);
    const weekSubText = weeklyStreakLabel(streak);
    if (weekSub.textContent !== weekSubText) weekSub.textContent = weekSubText;

    const plantText = gardenLabel(state.garden.totalFocusMin);
    if (plantEl.textContent !== plantText) plantEl.textContent = plantText;
    const streakText = streakLabel(calcStreak(state.sessions, now));
    if (streakEl.textContent !== streakText) streakEl.textContent = streakText;

    guideEl.hidden = guide === '';
    if (guide && guideEl.textContent !== guide) guideEl.textContent = guide;
  };

  update();
  const timer = window.setInterval(update, 250);
  dialog.addEventListener(
    'close',
    () => {
      window.clearInterval(timer);
    },
    { once: true },
  );

  mountDialog(dialog);
  closeBtn.focus();
}
