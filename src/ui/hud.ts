import type { AppController } from '../app/controller';
import { currentGoal } from '../app/controller';
import { roomManager } from '../app/room';
import { SOUND_OPTIONS } from '../audio/sounds';
import { breakGuideFor } from '../domain/break-guide';
import { gardenLabel } from '../domain/garden';
import { calcStreak, streakLabel } from '../domain/sessions';
import { formatClock, remainingMs } from '../domain/timer';
import type { SoundId } from '../domain/types';
import { REACTION_LABELS, type ReactionKind } from '../realtime/types';
import { h, icon, iconLabel } from './dom';
import { openGoalDialog } from './goal-dialog';

export type HudCallbacks = {
  onOpenStats(): void;
  onEndRequest(): void;
};

export type HudHandle = {
  update(): void;
  tick(now?: number): void;
  destroy(): void;
};

const BASE_TITLE = '모각실 — 3D 우리 반 자습실';

const STATE_LABEL: Record<string, string> = {
  idle: '준비됨',
  focusing: '집중 중',
  paused: '일시정지',
  break: '휴식 중',
  breakPaused: '휴식 일시정지',
};

export function mountHud(
  container: HTMLElement,
  controller: AppController,
  callbacks: HudCallbacks,
): HudHandle {
  let customMode = false;
  let actionSig = '';
  let viewSig = '';
  let lastTitle = '';
  let lastClock = '';
  let lastStateKey = '';
  let lastStreakText = '';
  let lastPlantText = '';
  let lastGoalText = '';
  let milestoneKey = '';
  let announced5 = false;
  let announced1 = false;
  let lastSecond = -1;
  let lastReactionDisabled = false;

  // --- 타이머 표시 ---
  const clockEl = h('div', { class: 'hud__clock', role: 'timer', 'aria-label': '남은 시간' }, '25:00');
  const stateLabel = h('span', { class: 'hud__state-label' }, '준비됨');
  const timerBlock = h(
    'div',
    { class: 'hud__timer' },
    h('div', { class: 'hud__state' }, stateLabel),
    clockEl,
  );

  const actionsEl = h('div', { class: 'hud__actions' });

  // --- 집중 시간 프리셋 ---
  const btn25 = h('button', { type: 'button', class: 'seg__btn' }, '25분');
  const btn50 = h('button', { type: 'button', class: 'seg__btn' }, '50분');
  const btnCustom = h('button', { type: 'button', class: 'seg__btn' }, '직접');
  const customInput = h('input', {
    type: 'number',
    class: 'input input--compact',
    min: 5,
    max: 90,
    step: 5,
    inputmode: 'numeric',
    'aria-label': '직접 집중 시간(분)',
    value: 25,
  });

  const commitCustom = () => {
    const n = Number(customInput.value);
    if (!Number.isFinite(n)) {
      customInput.value = String(controller.store.getState().settings.focusMin);
      return;
    }
    const clamped = Math.min(90, Math.max(5, Math.round(n)));
    customInput.value = String(clamped);
    if (clamped !== controller.store.getState().settings.focusMin) {
      controller.updateSettings({ focusMin: clamped });
    }
  };

  btn25.addEventListener('click', () => {
    customMode = false;
    controller.updateSettings({ focusMin: 25 });
  });
  btn50.addEventListener('click', () => {
    customMode = false;
    controller.updateSettings({ focusMin: 50 });
  });
  btnCustom.addEventListener('click', () => {
    customMode = true;
    const current = controller.store.getState().settings.focusMin;
    if (current === 25 || current === 50) {
      customInput.value = '30';
      controller.updateSettings({ focusMin: 30 });
    } else {
      customInput.value = String(current);
    }
    update();
    customInput.focus();
    customInput.select();
  });
  customInput.addEventListener('change', commitCustom);
  customInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitCustom();
      customInput.blur();
    }
  });

  const breakShortBtn = h('button', { type: 'button', class: 'btn btn--outline btn--sm' }, '짧은 휴식');
  const breakLongBtn = h('button', { type: 'button', class: 'btn btn--outline btn--sm' }, '긴 휴식');
  breakShortBtn.addEventListener('click', () => {
    controller.startBreak(controller.store.getState().settings.breakMin);
  });
  breakLongBtn.addEventListener('click', () => {
    controller.startBreak(controller.store.getState().settings.longBreakMin);
  });

  const presetsEl = h(
    'div',
    { class: 'hud__presets' },
    h(
      'div',
      { class: 'hud__preset-group' },
      h('span', { class: 'hud__preset-label', id: 'focus-len-label' }, '집중 길이'),
      h(
        'div',
        { class: 'seg', role: 'group', 'aria-labelledby': 'focus-len-label' },
        btn25,
        btn50,
        btnCustom,
      ),
      h('div', { class: 'hud__custom' }, customInput, h('span', { class: 'hud__unit' }, '분')),
    ),
    h('div', { class: 'hud__preset-group' }, breakShortBtn, breakLongBtn),
  );

  // --- 메타 칩 ---
  const goalText = h('span', { class: 'hud__goal-text' }, '목표 적기');
  const goalChip = h(
    'button',
    { type: 'button', class: 'hud__chip hud__chip--btn hud__goal-chip' },
    icon('target'),
    goalText,
  );
  goalChip.addEventListener('click', () => openGoalDialog(controller));

  // --- 함께 반응 보내기 (방에 있을 때만 표시) ---
  const reactionButtons: HTMLButtonElement[] = [];
  const reactionsEl = h('div', {
    class: 'hud__reactions',
    role: 'group',
    'aria-label': '함께 반응 보내기',
    hidden: true,
  });
  const reactionIcon: Record<ReactionKind, 'target' | 'cup' | 'sparkle'> = {
    focus: 'target',
    break: 'cup',
    cheer: 'sparkle',
  };
  for (const kind of ['focus', 'break', 'cheer'] as const) {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'hud__react',
        'aria-label': `${REACTION_LABELS[kind]} 반응 보내기`,
        title: `${REACTION_LABELS[kind]} 보내기 (10초에 1번)`,
      },
      icon(reactionIcon[kind]),
    );
    btn.addEventListener('click', () => {
      void roomManager.sendReaction(kind).then((ok) => {
        if (ok) tick();
      });
    });
    reactionButtons.push(btn);
    reactionsEl.append(btn);
  }
  const syncReactionButtons = () => {
    if (reactionsEl.hidden) return;
    const disabled = roomManager.reactionCooldownRemaining() > 0;
    if (disabled === lastReactionDisabled) return;
    lastReactionDisabled = disabled;
    for (const btn of reactionButtons) btn.disabled = disabled;
  };

  const viewToggleBtn = h('button', {
    type: 'button',
    class: 'hud__chip hud__chip--btn',
  });

  const soundSelect = h('select', {
    class: 'hud__sound-select',
    'aria-label': '배경 소리',
  });
  for (const opt of SOUND_OPTIONS) {
    soundSelect.append(h('option', { value: opt.id }, opt.label));
  }
  soundSelect.addEventListener('change', () => {
    controller.updateSettings({ soundId: soundSelect.value as SoundId });
  });
  const soundWrap = h('label', { class: 'hud__sound' }, icon('sound'), soundSelect);

  const plantText = h('span', {}, '화분 0단계');
  const plantChip = h(
    'button',
    { type: 'button', class: 'hud__chip hud__chip--btn', 'aria-label': '기록과 화분 보기' },
    icon('sprout'),
    plantText,
  );
  plantChip.addEventListener('click', () => callbacks.onOpenStats());

  const streakText = h('span', {}, '0일 연속');
  const streakChip = h('span', { class: 'hud__chip' }, icon('flame'), streakText);

  const sessionInfo = h('p', { class: 'hud__session-info', hidden: true });

  const hud = h(
    'footer',
    { class: 'hud', 'aria-label': '타이머와 오늘 기록' },
    h('div', { class: 'hud__main' }, timerBlock, actionsEl),
    h(
      'div',
      { class: 'hud__sub' },
      sessionInfo,
      presetsEl,
      h(
        'div',
        { class: 'hud__meta' },
        reactionsEl,
        goalChip,
        viewToggleBtn,
        soundWrap,
        plantChip,
        streakChip,
      ),
    ),
  );
  container.replaceChildren(hud);

  function renderActions() {
    const state = controller.store.getState();
    const active = state.active;
    const seated = Boolean(state.profile?.seatId);
    const sig = `${active?.state ?? 'idle'}|${seated}|${state.settings.focusMin}`;
    if (sig === actionSig) return;
    actionSig = sig;
    actionsEl.replaceChildren();

    const button = (
      cls: string,
      iconName: Parameters<typeof iconLabel>[0],
      label: string,
      onClick: () => void,
      opts: { pulse?: boolean; disabled?: boolean; title?: string } = {},
    ): HTMLButtonElement => {
      const btn = h(
        'button',
        {
          type: 'button',
          class: `btn ${cls}${opts.pulse ? ' btn-pulse' : ''}`,
          disabled: opts.disabled,
          title: opts.title,
        },
        iconLabel(iconName, label),
      );
      btn.addEventListener('click', onClick);
      return btn;
    };

    if (!active) {
      actionsEl.append(
        button('btn--primary hud__primary', 'play', `집중 시작 · ${state.settings.focusMin}분`, () => controller.startFocus(), {
          pulse: true,
          disabled: !seated,
          title: seated ? undefined : '먼저 앉을 자리를 골라 주세요',
        }),
      );
      return;
    }
    if (active.state === 'focusing') {
      actionsEl.append(
        button('btn--outline', 'pause', '일시정지', () => controller.pauseTimer()),
        button('btn--ghost', 'stop', '여기까지', () => callbacks.onEndRequest()),
      );
    } else if (active.state === 'paused') {
      actionsEl.append(
        button('btn--primary', 'play', '계속하기', () => controller.resumeTimer(), { pulse: true }),
        button('btn--ghost', 'stop', '여기까지', () => callbacks.onEndRequest()),
      );
    } else if (active.state === 'break') {
      actionsEl.append(
        button('btn--outline', 'pause', '휴식 일시정지', () => controller.pauseTimer()),
        button('btn--ghost', 'stop', '휴식 마치기', () => controller.skipBreak()),
      );
    } else {
      actionsEl.append(
        button('btn--primary', 'play', '휴식 계속하기', () => controller.resumeTimer(), { pulse: true }),
        button('btn--ghost', 'stop', '휴식 마치기', () => controller.skipBreak()),
      );
    }
  }

  function update() {
    const state = controller.store.getState();
    const now = Date.now();
    const settings = state.settings;
    const active = state.active;
    const seated = Boolean(state.profile?.seatId);

    // 설정에서 25·50분으로 되돌리면 직접 입력 모드를 닫는다.
    if (customMode && (settings.focusMin === 25 || settings.focusMin === 50)) customMode = false;

    // 프리셋 상태
    const isCustom = customMode || (settings.focusMin !== 25 && settings.focusMin !== 50);
    btn25.classList.toggle('is-active', !isCustom && settings.focusMin === 25);
    btn50.classList.toggle('is-active', !isCustom && settings.focusMin === 50);
    btnCustom.classList.toggle('is-active', isCustom);
    btn25.setAttribute('aria-pressed', String(!isCustom && settings.focusMin === 25));
    btn50.setAttribute('aria-pressed', String(!isCustom && settings.focusMin === 50));
    btnCustom.setAttribute('aria-pressed', String(isCustom));
    if (document.activeElement !== customInput) customInput.value = String(settings.focusMin);
    presetsEl.classList.toggle('hud__presets--custom', isCustom);
    for (const el of [btn25, btn50, btnCustom, customInput, breakShortBtn, breakLongBtn]) {
      (el as HTMLButtonElement | HTMLInputElement).disabled = !seated;
    }
    breakShortBtn.replaceChildren(iconLabel('cup', `휴식 ${settings.breakMin}분`));
    breakLongBtn.replaceChildren(iconLabel('cup', `긴 휴식 ${settings.longBreakMin}분`));
    presetsEl.hidden = Boolean(active);
    sessionInfo.hidden = !active;
    if (active) {
      const info =
        active.state === 'focusing'
          ? `집중 ${active.plannedMin}분 블록 · 끝나면 화분이 한 단계 자라요`
          : active.state === 'paused'
            ? '일시정지했어요 · 계속하기를 누르면 이어져요'
            : active.state === 'break'
              ? `${active.plannedMin}분 휴식 중 · ${breakGuideFor(active.firstStartedAt)}`
              : `휴식이 멈춰 있어요 · ${breakGuideFor(active.firstStartedAt)}`;
      if (sessionInfo.textContent !== info) sessionInfo.textContent = info;
    }

    // 타이머 상태
    const stateKey = active?.state ?? 'idle';
    if (stateKey !== lastStateKey) {
      lastStateKey = stateKey;
      stateLabel.textContent = STATE_LABEL[stateKey] ?? '준비됨';
      hud.dataset.state = stateKey;
    }

    renderActions();

    const roomNow = state.room;
    reactionsEl.hidden = !(roomNow && roomNow.connection === 'online');
    if (!reactionsEl.hidden) syncReactionButtons();

    if (soundSelect.value !== settings.soundId) soundSelect.value = settings.soundId;

    // 오늘의 목표
    const goal = currentGoal(state.goal, now);
    const nextGoal = goal ? `목표: ${goal.text}` : '목표 적기';
    if (nextGoal !== lastGoalText) {
      lastGoalText = nextGoal;
      goalText.textContent = nextGoal;
      goalChip.title = goal ? `오늘의 목표: ${goal.text} (눌러서 고치기)` : '오늘의 목표 적기';
      goalChip.classList.toggle('hud__goal-chip--empty', !goal);
    }

    // 화분·연속 일수
    const nextPlant = gardenLabel(state.garden.totalFocusMin);
    if (nextPlant !== lastPlantText) {
      lastPlantText = nextPlant;
      plantText.textContent = nextPlant;
      plantChip.setAttribute('aria-label', `${nextPlant} · 기록 보기`);
    }
    const streak = calcStreak(state.sessions, now);
    const nextStreak = streakLabel(streak);
    if (nextStreak !== lastStreakText) {
      lastStreakText = nextStreak;
      streakText.textContent = nextStreak;
    }

    // 3D/2D 전환 버튼
    const viewMode = state.profile?.viewMode ?? '2d';
    const targetMode = viewMode === '3d' ? '2d' : '3d';
    const targetUnsupported = targetMode === '3d' && state.webglIssue === 'unsupported';
    const nextViewSig = `${viewMode}|${targetUnsupported}`;
    if (nextViewSig !== viewSig) {
      viewSig = nextViewSig;
      const label = targetMode === '3d' ? '3D로 보기' : '2D로 보기';
      viewToggleBtn.replaceChildren(icon(targetMode === '3d' ? 'cube' : 'grid'), h('span', {}, label));
      viewToggleBtn.setAttribute('aria-label', label);
      viewToggleBtn.disabled = targetUnsupported;
      viewToggleBtn.title = targetUnsupported ? '이 기기에서는 3D 보기를 지원하지 않아요' : '';
      viewToggleBtn.addEventListener('click', () => {
        const current = controller.store.getState().profile?.viewMode ?? '2d';
        controller.setViewMode(current === '3d' ? '2d' : '3d');
      });
    }

    tick(now);
  }

  function tick(now = Date.now()) {
    const state = controller.store.getState();
    const active = state.active;
    let clockText: string;
    let title: string;
    if (!active) {
      clockText = `${String(state.settings.focusMin).padStart(2, '0')}:00`;
      title = BASE_TITLE;
    } else {
      const rem = remainingMs(active, now);
      clockText = formatClock(rem);
      title = `(${clockText}) 모각실`;
      if (active.state === 'focusing') {
        const key = `${active.firstStartedAt}_${active.plannedMin}`;
        if (key !== milestoneKey) {
          milestoneKey = key;
          announced5 = false;
          announced1 = false;
        }
        if (!announced5 && active.plannedMin > 5 && rem <= 5 * 60_000 && rem > 0) {
          announced5 = true;
          controller.announce('5분 남았어요.');
        }
        if (!announced1 && active.plannedMin > 1 && rem <= 60_000 && rem > 0) {
          announced1 = true;
          controller.announce('1분 남았어요.');
        }
      }
    }
    if (clockText !== lastClock) {
      lastClock = clockText;
      clockEl.textContent = clockText;
      clockEl.setAttribute('aria-label', active ? `남은 시간 ${clockText}` : `집중 시간 ${clockText}`);
    }
    if (title !== lastTitle) {
      lastTitle = title;
      document.title = title;
    }
    if (!reactionsEl.hidden) syncReactionButtons();
    const sec = Math.floor(now / 1000);
    if (sec !== lastSecond) {
      lastSecond = sec;
      const nextStreak = streakLabel(calcStreak(state.sessions, now));
      if (nextStreak !== lastStreakText) {
        lastStreakText = nextStreak;
        streakText.textContent = nextStreak;
      }
    }
  }

  update();
  const timer = window.setInterval(() => tick(), 250);

  return {
    update,
    tick,
    destroy() {
      window.clearInterval(timer);
      if (document.title !== BASE_TITLE) document.title = BASE_TITLE;
      container.replaceChildren();
    },
  };
}
