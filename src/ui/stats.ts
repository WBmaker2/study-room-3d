import type { AppController } from '../app/controller';
import { currentGoal } from '../app/controller';
import { fruitCount, hasFlower, plantStage } from '../domain/garden';
import {
  WEEKDAY_KO,
  calcStreak,
  calcWeeklyStreak,
  daySummary,
  heatmapWeeks,
  lastSevenDays,
  recentSessions,
  streakLabel,
  weeklyStats,
  weeklyStreakLabel,
} from '../domain/sessions';
import { formatTimeOfDay, localDate } from '../domain/timer';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel, relativeDateLabel } from './dom';
import { downloadReportCard } from './report-card';

export function openStatsDialog(controller: AppController, now = Date.now()): void {
  const state = controller.store.getState();
  const { sessions, garden } = state;
  const today = daySummary(sessions, localDate(now));
  const streak = calcStreak(sessions, now);
  const stage = plantStage(garden.totalFocusMin);
  const flower = hasFlower(garden.totalFocusMin);
  const fruits = fruitCount(garden.totalFocusMin);
  const bars = lastSevenDays(sessions, now);
  const maxMin = Math.max(1, ...bars.map((b) => b.focusMin));
  const week = weeklyStats(sessions, now, state.settings.weeklyGoalBlocks);
  const weekStreak = calcWeeklyStreak(sessions, now, state.settings.weeklyGoalBlocks);
  const cells = heatmapWeeks(sessions, now, 4);
  const goal = currentGoal(state.goal, now);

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
        `${stage}단계${flower ? ' · 꽃' : ''}${fruits > 0 ? ` · 열매 ${fruits}` : ''}`,
      ),
      h(
        'span',
        { class: 'stat-card__sub' },
        flower
          ? fruits >= 3
            ? '열매 3개를 모두 맺었어요'
            : `꽃이 폈어요 · ${50 - ((garden.totalFocusMin - 125) % 50)}분 더 모으면 열매`
          : stage === 0
            ? '25분을 모으면 첫 잎이 나요'
            : `${125 - garden.totalFocusMin}분 더 모으면 꽃이 펴요`,
      ),
    ),
  );

  // 이번 주 목표
  const goalPct = Math.min(100, Math.round((week.blocks / week.goalBlocks) * 100));
  const weekFill = h('div', { class: 'goal-bar__fill' });
  weekFill.style.width = `${goalPct}%`;
  const weeklySection = h(
    'section',
    { class: 'stats-section', 'aria-labelledby': 'weekly-title' },
    h(
      'div',
      { class: 'stats-section__head' },
      h('h3', { id: 'weekly-title' }, '이번 주 목표'),
      h(
        'span',
        { class: `weekly-badge${week.achieved ? ' weekly-badge--done' : ''}` },
        weekStreak.weeks > 0 ? weeklyStreakLabel(weekStreak) : '주간 목표',
      ),
    ),
    h(
      'div',
      { class: 'goal-card' },
      h(
        'div',
        { class: 'goal-card__row' },
        h(
          'p',
          { class: 'goal-card__count' },
          h('strong', {}, String(week.blocks)),
          ` / ${week.goalBlocks}블록`,
        ),
        h(
          'p',
          { class: 'goal-card__meta' },
          `이번 주 ${week.focusMin}분 · 공부한 날 ${week.activeDays}일`,
        ),
      ),
      h(
        'div',
        {
          class: 'goal-bar',
          role: 'progressbar',
          'aria-label': '이번 주 목표 달성률',
          'aria-valuemin': '0',
          'aria-valuemax': String(week.goalBlocks),
          'aria-valuenow': String(Math.min(week.goalBlocks, week.blocks)),
          'aria-valuetext': `${week.blocks}/${week.goalBlocks}블록`,
        },
        weekFill,
      ),
      h(
        'p',
        { class: 'goal-card__hint' },
        week.achieved
          ? '이번 주 목표를 채웠어요. 남은 블록은 보너스로 쌓여요.'
          : `${week.goalBlocks - week.blocks}블록 더 모으면 이번 주 목표를 채워요.`,
      ),
    ),
  );

  // 최근 4주 히트맵
  const activeDays = cells.filter((c) => !c.isFuture && c.focusMin > 0).length;
  const totalHeat = cells.reduce((sum, c) => sum + (c.isFuture ? 0 : c.focusMin), 0);
  const heatGrid = h('div', { class: 'heatmap__grid', 'aria-hidden': 'true' });
  for (const day of ['월', '화', '수', '목', '금', '토', '일']) {
    heatGrid.append(h('span', { class: 'heatmap__day' }, day));
  }
  for (const cell of cells) {
    let level = 0;
    if (cell.focusMin > 0) level = 1;
    if (cell.focusMin >= 25) level = 2;
    if (cell.focusMin >= 50) level = 3;
    if (cell.focusMin >= 75) level = 4;
    const dayNum = Number(cell.date.slice(8, 10));
    heatGrid.append(
      h(
        'span',
        {
          class: `heat-cell heat-cell--l${level}${cell.isToday ? ' heat-cell--today' : ''}${cell.isFuture ? ' heat-cell--future' : ''}`,
          title: `${cell.date} · ${cell.focusMin}분`,
        },
        String(dayNum),
      ),
    );
  }
  const heatSection = h(
    'section',
    { class: 'stats-section', 'aria-labelledby': 'heat-title' },
    h('h3', { id: 'heat-title' }, '최근 4주'),
    h(
      'div',
      {
        class: 'heatmap',
        role: 'img',
        'aria-label': `최근 4주 기록: ${activeDays}일 공부, 모두 ${totalHeat}분`,
      },
      heatGrid,
    ),
  );

  // 최근 7일 막대 그래프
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

  // 최근 세션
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

  // 리포트 카드
  const reportStatus = h('p', { class: 'report-status', 'aria-live': 'polite' });
  const weekReportBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('download', '주간 리포트 PNG'),
  );
  weekReportBtn.addEventListener('click', () => {
    reportStatus.textContent = '주간 리포트를 그리는 중…';
    void downloadReportCard(controller, 'week').then((file) => {
      reportStatus.textContent = file
        ? `주간 리포트를 저장했어요 (${file})`
        : '리포트 이미지를 만들지 못했어요.';
    });
  });
  const monthReportBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('download', '월간 리포트 PNG'),
  );
  monthReportBtn.addEventListener('click', () => {
    reportStatus.textContent = '월간 리포트를 그리는 중…';
    void downloadReportCard(controller, 'month').then((file) => {
      reportStatus.textContent = file
        ? `월간 리포트를 저장했어요 (${file})`
        : '리포트 이미지를 만들지 못했어요.';
    });
  });
  const reportSection = h(
    'section',
    { class: 'stats-section', 'aria-labelledby': 'report-title' },
    h('h3', { id: 'report-title' }, '리포트 카드'),
    h(
      'p',
      { class: 'field__hint' },
      goal
        ? `오늘의 목표 “${goal.text}” 를 마음에 두고 이번 주를 돌아봐요. 리포트는 이 기기에서 이미지로 만들어 저장돼요.`
        : '이번 주·이번 달 기록을 이미지 카드로 저장해 보세요. 이미지는 이 기기에서만 만들어져요.',
    ),
    h('div', { class: 'form-actions-inline' }, weekReportBtn, monthReportBtn),
    reportStatus,
  );

  const body = h(
    'div',
    { class: 'modal__body' },
    summary,
    weeklySection,
    heatSection,
    h(
      'section',
      { class: 'stats-section', 'aria-labelledby': 'chart-title' },
      h('h3', { id: 'chart-title' }, '최근 7일'),
      chart,
    ),
    recentSection,
    reportSection,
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
