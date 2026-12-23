import type { AppController } from '../app/controller';
import { hasFlower, plantStage } from '../domain/garden';
import {
  WEEKDAY_KO,
  calcStreak,
  daySummary,
  lastSevenDays,
  recentSessions,
  streakLabel,
} from '../domain/sessions';
import { formatTimeOfDay, localDate } from '../domain/timer';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel, relativeDateLabel } from './dom';

export function openStatsDialog(controller: AppController, now = Date.now()): void {
  const state = controller.store.getState();
  const { sessions, garden } = state;
  const today = daySummary(sessions, localDate(now));
  const streak = calcStreak(sessions, now);
  const stage = plantStage(garden.totalFocusMin);
  const flower = hasFlower(garden.totalFocusMin);
  const bars = lastSevenDays(sessions, now);
  const maxMin = Math.max(1, ...bars.map((b) => b.focusMin));

  const dialog = createDialog('modal--stats');
  dialog.setAttribute('aria-labelledby', 'stats-title');

  const header = h(
    'div',
    { class: 'modal__header' },
    h('div', { class: 'modal__eyebrow' }, icon('chart'), h('span', {}, '기록과 성장')),
    h('h2', { id: 'stats-title' }, '기록과 성장'),
    h('p', { class: 'modal__subtitle' }, '쌓인 시간은 이 기기 안에만 조용히 남아요.'),
  );

  const summary = h(
    'div',
    { class: 'stat-grid' },
    h(
      'div',
      { class: 'stat-card stat-card--hero' },
      h('span', { class: 'stat-card__label' }, '오늘의 집중'),
      h('strong', { class: 'stat-card__value' }, `${today.focusMin}분`),
      h('span', { class: 'stat-card__sub' }, `${today.blocks}블록 완료`),
    ),
    h(
      'div',
      { class: 'stat-card' },
      h('span', { class: 'stat-card__label' }, icon('flame'), '연속 일수'),
      h('strong', { class: 'stat-card__value stat-card__value--sm' }, streakLabel(streak)),
      h(
        'span',
        { class: 'stat-card__sub' },
        streak.days > 0 && !streak.includesToday
          ? '오늘 한 블록을 마치면 이어져요'
          : '하루 한 블록이면 이어져요',
      ),
    ),
    h(
      'div',
      { class: 'stat-card' },
      h('span', { class: 'stat-card__label' }, icon('sprout'), '내 화분'),
      h(
        'strong',
        { class: 'stat-card__value stat-card__value--sm' },
        `${stage}단계${flower ? ' · 꽃' : ''}`,
      ),
      h(
        'span',
        { class: 'stat-card__sub' },
        flower
          ? '꽃 한 송이가 활짝 폈어요'
          : stage === 0
            ? '25분을 모으면 첫 잎이 나요'
            : `${125 - garden.totalFocusMin}분 더 모으면 꽃이 펴요`,
      ),
    ),
  );

  const chartLabel = `최근 7일 집중 시간: ${bars
    .map((b) => `${WEEKDAY_KO[b.weekday]}요일 ${b.focusMin}분`)
    .join(', ')}`;
  const chart = h('div', { class: 'chart', role: 'img', 'aria-label': chartLabel });
  for (const bar of bars) {
    const level = bar.focusMin <= 0 ? 0 : Math.max(1, Math.round((bar.focusMin / maxMin) * 10));
    chart.append(
      h(
        'div',
        { class: `chart__col${bar.isToday ? ' chart__col--today' : ''}` },
        h('span', { class: 'chart__value' }, bar.focusMin > 0 ? `${bar.focusMin}분` : ''),
        h(
          'div',
          { class: 'chart__track' },
          h('div', { class: `chart__bar chart__bar--h${level}` }),
        ),
        h(
          'span',
          { class: 'chart__day' },
          WEEKDAY_KO[bar.weekday],
          bar.isToday ? h('small', {}, '오늘') : null,
        ),
      ),
    );
  }

  const recent = recentSessions(sessions, 8);
  const recentSection = h('section', { class: 'stats-section', 'aria-labelledby': 'recent-title' });
  recentSection.append(h('h3', { id: 'recent-title' }, '최근 세션'));
  if (recent.length === 0) {
    recentSection.append(
      h('p', { class: 'empty-note' }, '아직 세션이 없어요. 첫 집중을 시작해 볼까요?'),
    );
  } else {
    const list = h('ul', { class: 'session-list' });
    for (const s of recent) {
      list.append(
        h(
          'li',
          { class: 'session-item' },
          h(
            'span',
            { class: 'session-item__when' },
            `${relativeDateLabel(s.date, now)} ${formatTimeOfDay(s.startedAt)}~${formatTimeOfDay(s.endedAt)}`,
          ),
          h(
            'span',
            { class: `session-item__what${s.completed ? '' : ' session-item__what--partial'}` },
            `${s.focusMin}분 ${s.completed ? '완료' : '기록'}`,
          ),
        ),
      );
    }
    recentSection.append(list);
  }

  const body = h(
    'div',
    { class: 'modal__body' },
    summary,
    h(
      'section',
      { class: 'stats-section', 'aria-labelledby': 'week-title' },
      h('h3', { id: 'week-title' }, '최근 7일'),
      chart,
    ),
    recentSection,
  );

  const closeBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary btn-pulse' },
    iconLabel('check', '교실로'),
  );
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.append(header, body, h('div', { class: 'modal__footer' }, closeBtn));
  mountDialog(dialog);
  closeBtn.focus();
}
