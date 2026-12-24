import type { Recovery } from '../app/bootstrap';
import type { AppController } from '../app/controller';
import { currentGoal } from '../app/controller';
import { buildSeatOccupants, firstEmptySeat, toScenePeers } from '../app/selectors';
import type { AppState, CompletionState } from '../app/store';
import { breakGuideAt } from '../domain/break-guide';
import { booksOnDesk, fruitCount, hasFlower, plantStage } from '../domain/garden';
import { daySummary } from '../domain/sessions';
import { focusElapsedMs, isManualEndRecordable, localDate } from '../domain/timer';
import type { SceneHandle, SceneViewModel } from '../scene/scene';
import { createDialog, mountDialog } from './dialogs';
import { formatDurationKo, h, icon, iconLabel } from './dom';
import { mountGridView, type GridViewHandle } from './grid-view';
import { mountHud } from './hud';
import { REACTION_LABELS } from '../realtime/types';
import { openProjectorDialog } from './projector';
import { openRoomDialog } from './room-dialogs';
import { openSeatDialog } from './seat-dialog';
import { openSettingsDialog } from './settings';
import { openStatsDialog } from './stats';

export function mountClassroom(root: HTMLElement, controller: AppController): () => void {
  const store = controller.store;
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let mounted = true;

  // ---------- 상단 바 ----------
  const todayChip = h('span', { class: 'today-chip' }, '오늘 0분 · 0블록');
  const statsBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': '기록 보기' },
    iconLabel('chart', '기록'),
  );
  statsBtn.addEventListener('click', () => openStatsDialog(controller));
  const roomChip = h('button', { type: 'button', class: 'room-chip', hidden: true });
  roomChip.addEventListener('click', () => openRoomDialog(controller));
  const roomBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': '방 만들기·입장' },
    iconLabel('users', '방'),
  );
  roomBtn.addEventListener('click', () => openRoomDialog(controller));
  const seatBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': '자리 바꾸기' },
    iconLabel('chair', '자리'),
  );
  seatBtn.addEventListener('click', () => openSeatDialog(controller));
  const projectorBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': '발표 모드 열기' },
    iconLabel('screen', '발표'),
  );
  projectorBtn.addEventListener('click', () => openProjectorDialog(controller));
  const settingsBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': '설정 열기' },
    iconLabel('gear', '설정'),
  );
  settingsBtn.addEventListener('click', () => openSettingsDialog(controller));

  const topbar = h(
    'header',
    { class: 'topbar' },
    h(
      'div',
      { class: 'topbar__brand' },
      h('span', { class: 'brand-mark brand-mark--sm', 'aria-hidden': 'true' }, icon('sprout')),
      h(
        'div',
        { class: 'topbar__titles' },
        h('p', { class: 'eyebrow' }, '3D 우리 반 자습실'),
        h('h1', {}, '모각실'),
      ),
    ),
    h(
      'div',
      { class: 'topbar__right' },
      roomChip,
      todayChip,
      roomBtn,
      seatBtn,
      projectorBtn,
      statsBtn,
      settingsBtn,
    ),
  );

  const virtualNote = h(
    'p',
    { class: 'virtual-note' },
    h('span', { class: 'virtual-note__dot', 'aria-hidden': 'true' }),
    '지금 보이는 친구는 연습용이에요',
  );

  // ---------- 무대(3D/2D) ----------
  const stageHost = h('div', { class: 'stage stage--grid' });
  const autoSeatBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary btn--sm btn-pulse' },
    iconLabel('check', '자동으로 앉기'),
  );
  autoSeatBtn.addEventListener('click', () => {
    const occupant = buildSeatOccupants(store.getState(), Date.now());
    const seatId = firstEmptySeat(occupant);
    if (seatId) controller.chooseSeat(seatId);
  });
  const seatBanner = h(
    'div',
    { class: 'seat-banner', role: 'status' },
    h(
      'p',
      { class: 'seat-banner__text' },
      h('strong', {}, '앉을 자리를 골라 주세요.'),
      ' 빈 책상을 눌러도 앉을 수 있어요.',
    ),
    autoSeatBtn,
  );
  seatBanner.hidden = true;

  const toolBtn = (label: string, iconName: Parameters<typeof icon>[0], action: () => void) => {
    const btn = h(
      'button',
      { type: 'button', class: 'tool-btn', 'aria-label': label, title: label },
      icon(iconName),
    );
    btn.addEventListener('click', action);
    return btn;
  };
  const toolsEl = h(
    'div',
    { class: 'stage__tools', role: 'group', 'aria-label': '3D 시점 조작', hidden: true },
    toolBtn('왼쪽으로 돌기', 'chevronLeft', () => sceneHandle?.rotateBy(-10)),
    toolBtn('오른쪽으로 돌기', 'chevronRight', () => sceneHandle?.rotateBy(10)),
    toolBtn('더 가까이', 'plus', () => sceneHandle?.zoomBy(1.15)),
    toolBtn('더 멀리', 'minus', () => sceneHandle?.zoomBy(1 / 1.15)),
    toolBtn('시점 초기화', 'reset', () => sceneHandle?.resetView()),
  );

  const hintEl = h(
    'p',
    { class: 'stage__hint', hidden: true },
    '드래그해서 둘러보기 · 휠/핀치로 확대 · 빈 책상을 클릭해 앉기',
  );
  const loadingEl = h('div', { class: 'stage__loading', hidden: true }, '교실을 준비하고 있어요…');
  const cheerEl = h(
    'div',
    { class: 'stage-cheer', role: 'status', hidden: true },
    '연습 친구들이 함께 기뻐해요!',
  );
  const roomOfflineEl = h(
    'p',
    { class: 'room-offline', role: 'status', hidden: true },
    '연결이 끊겨 혼자 모드로 계속해요. 타이머는 그대로 이어져요.',
  );
  let cheerTimer = 0;
  const showCheer = () => {
    window.clearTimeout(cheerTimer);
    cheerEl.hidden = false;
    cheerTimer = window.setTimeout(() => {
      cheerEl.hidden = true;
    }, 2600);
  };

  const stageWrap = h(
    'section',
    { class: 'stage-wrap', 'aria-label': '자습실 교실' },
    stageHost,
    seatBanner,
    toolsEl,
    hintEl,
    loadingEl,
    cheerEl,
    roomOfflineEl,
  );

  const hudContainer = h('div', { class: 'classroom__hud' });
  const mainEl = h('main', { class: 'classroom__main' }, virtualNote, stageWrap);
  const page = h('div', { class: 'classroom' }, topbar, mainEl, hudContainer);
  root.replaceChildren(page);

  const hud = mountHud(hudContainer, controller, {
    onOpenStats: () => openStatsDialog(controller),
    onEndRequest: () => openEndDialog(),
  });

  // ---------- 장면/그리드 수명주기 ----------
  let sceneHandle: SceneHandle | null = null;
  let sceneLoading = false;
  let sceneToken = 0;
  let gridHandle: GridViewHandle | null = null;

  function effectiveReducedMotion(state: AppState): boolean {
    return state.settings.reducedMotion || motionQuery.matches;
  }

  function buildSceneVm(state = store.getState(), now = Date.now()): SceneViewModel {
    const occupants = buildSeatOccupants(state, now);
    const profile = state.profile;
    const goal = currentGoal(state.goal, now);
    const total = state.garden.totalFocusMin;
    return {
      mySeatId: profile?.seatId ?? null,
      nickname: profile?.nickname ?? '',
      avatarColor: profile?.avatarColor ?? '#3b82f6',
      lampColor: profile?.lampColor ?? '#fbbf24',
      accessory: profile?.accessory ?? 0,
      plantStage: plantStage(total),
      hasFlower: hasFlower(total),
      fruits: fruitCount(total),
      books: booksOnDesk(state.garden.blocksCompleted),
      goalText: goal?.text ?? null,
      roomTheme: state.settings.roomTheme,
      raining: state.settings.soundId === 'rain',
      hour: new Date(now).getHours(),
      peers: toScenePeers(occupants),
      reducedMotion: effectiveReducedMotion(state),
    };
  }

  function disposeScene() {
    sceneToken += 1;
    sceneLoading = false;
    loadingEl.hidden = true;
    toolsEl.hidden = true;
    hintEl.hidden = true;
    seatBanner.hidden = true;
    if (sceneHandle) {
      sceneHandle.dispose();
      sceneHandle = null;
    }
  }

  function destroyGrid() {
    if (gridHandle) {
      gridHandle.destroy();
      gridHandle = null;
    }
  }

  function updateBanner(state: AppState) {
    const show = Boolean(sceneHandle && state.profile && state.profile.seatId === null);
    seatBanner.hidden = !show;
  }

  function syncStage() {
    if (!mounted) return;
    const state = store.getState();
    const profile = state.profile;
    const want3d = Boolean(
      profile && profile.viewMode === '3d' && state.webglIssue !== 'unsupported',
    );

    if (!want3d) {
      disposeScene();
      stageHost.className = 'stage stage--grid';
      if (gridHandle) {
        gridHandle.render();
      } else {
        stageHost.replaceChildren();
        gridHandle = mountGridView(stageHost, controller);
      }
      updateBanner(state);
      return;
    }

    if (gridHandle) {
      destroyGrid();
      stageHost.replaceChildren();
    }

    if (sceneHandle) {
      sceneHandle.update(buildSceneVm(state));
      toolsEl.hidden = false;
      hintEl.hidden = false;
      updateBanner(state);
      return;
    }

    if (sceneLoading) return;

    sceneLoading = true;
    stageHost.className = 'stage stage--3d';
    stageHost.replaceChildren();
    loadingEl.hidden = false;
    toolsEl.hidden = true;
    hintEl.hidden = true;
    seatBanner.hidden = true;
    const token = ++sceneToken;

    import('../scene/scene')
      .then((mod) => {
        if (!mounted || token !== sceneToken) return;
        sceneLoading = false;
        loadingEl.hidden = true;
        try {
          sceneHandle = mod.createClassroomScene(stageHost, buildSceneVm(), {
            onSeatClick: (seatId) => controller.chooseSeat(seatId),
            onContextLost: () => controller.reportContextLost(),
            onSuggest2d: () => showSuggest2dToast(),
          });
          toolsEl.hidden = false;
          hintEl.hidden = false;
          updateBanner(store.getState());
          refreshHeaderAndHud();
        } catch {
          sceneLoading = false;
          controller.reportWebglUnsupported();
        }
      })
      .catch(() => {
        if (!mounted || token !== sceneToken) return;
        sceneLoading = false;
        loadingEl.hidden = true;
        controller.reportWebglUnsupported();
      });
  }

  function refreshHeader(now = Date.now()) {
    const state = store.getState();
    const today = daySummary(state.sessions, localDate(now));
    const text = `오늘 ${today.focusMin}분 · ${today.blocks}블록`;
    if (todayChip.textContent !== text) todayChip.textContent = text;

    const room = state.room;
    if (room) {
      const count = room.peers.length + 1;
      const chipText = `방 ${room.meta.name} · ${count}명`;
      if (roomChip.textContent !== chipText) roomChip.textContent = chipText;
      roomChip.title = `방 코드 ${room.code} · 눌러서 방 상태 보기`;
      roomChip.setAttribute('aria-label', `${room.meta.name}, 참여 ${count}명, 방 상태 보기`);
      roomChip.hidden = false;
    } else {
      roomChip.hidden = true;
    }
    // 방 코드 링크로 들어온 학생 모드에서는 방 만들기 버튼을 숨긴다
    roomBtn.hidden = state.access.mode === 'guest';
    roomOfflineEl.hidden = !(room && room.connection === 'offline');

    const occupants = buildSeatOccupants(state, now);
    let hasVirtual = false;
    for (const occ of occupants.values()) {
      if (occ.isVirtual) {
        hasVirtual = true;
        break;
      }
    }
    virtualNote.hidden = !hasVirtual;
  }

  function refreshHeaderAndHud() {
    refreshHeader();
    hud.update();
  }

  // ---------- 대화상자 ----------
  let completionDialog: HTMLDialogElement | null = null;
  let recoveryDialog: HTMLDialogElement | null = null;
  let endDialog: HTMLDialogElement | null = null;

  /** 품질 하향 후에도 느리면 타이머를 끊지 않도록 비모달 토스트로 2D 전환을 제안한다. */
  function showSuggest2dToast() {
    const state = store.getState();
    if (!state.profile || state.profile.viewMode !== '3d') return;
    controller.showToast('화면이 조금 느려요. 2D 보기로 바꿀까요?', '2D로 전환', () => {
      controller.setViewMode('2d');
    });
  }

  function openCompletionDialog(info: CompletionState) {
    if (completionDialog) return;
    if (endDialog) {
      endDialog.close();
      endDialog = null;
    }
    const dialog = createDialog('modal--completion');
    dialog.setAttribute('aria-labelledby', 'completion-title');

    const viewBtn = h(
      'button',
      { type: 'button', class: 'btn btn--ghost' },
      iconLabel('chart', '바로 기록 보기'),
    );
    viewBtn.addEventListener('click', () => {
      controller.dismissCompletion();
      dialog.close();
      openStatsDialog(controller);
    });
    const breakBtn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn-pulse' },
      iconLabel('cup', '휴식 시작'),
    );
    breakBtn.addEventListener('click', () => {
      controller.acceptCompletionBreak();
      dialog.close();
    });

    dialog.append(
      h(
        'div',
        { class: 'modal__header modal__header--center' },
        h('div', { class: 'completion-badge', 'aria-hidden': 'true' }, icon('sprout')),
        h('div', { class: 'modal__eyebrow' }, '집중 완료'),
        h('h2', { id: 'completion-title' }, `${info.plannedMin}분 집중 완료!`),
        h(
          'p',
          { class: 'modal__subtitle' },
          `${info.breakMin}분 쉴까요? 완료한 블록은 오늘 기록과 화분에 담았어요.`,
        ),
        h('p', { class: 'modal__guide' }, breakGuideAt(Date.now())),
      ),
      h('div', { class: 'modal__footer modal__footer--center' }, viewBtn, breakBtn),
    );
    completionDialog = dialog;
    dialog.addEventListener('close', () => {
      completionDialog = null;
      if (controller.store.getState().completion) controller.dismissCompletion();
      if (mounted) refreshHeaderAndHud();
    });
    mountDialog(dialog);
    breakBtn.focus();
  }

  function openRecoveryDialog(recovery: Recovery) {
    if (!recovery || recoveryDialog) return;
    const dialog = createDialog('modal--recovery');
    dialog.setAttribute('aria-labelledby', 'recovery-title');

    const closeBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '확인');
    closeBtn.addEventListener('click', () => dialog.close());

    if (recovery.kind === 'completed') {
      const viewBtn = h(
        'button',
        { type: 'button', class: 'btn btn--primary btn-pulse' },
        iconLabel('chart', '기록 보기'),
      );
      viewBtn.addEventListener('click', () => {
        controller.dismissRecovery();
        dialog.close();
        openStatsDialog(controller);
      });
      dialog.append(
        h(
          'div',
          { class: 'modal__header modal__header--center' },
          h('div', { class: 'completion-badge', 'aria-hidden': 'true' }, icon('clock')),
          h('div', { class: 'modal__eyebrow' }, '타이머 복구'),
          h('h2', { id: 'recovery-title' }, '공부를 마쳤어요'),
          h(
            'p',
            { class: 'modal__subtitle' },
            `앱을 닫고 있는 사이 ${recovery.session.plannedMin}분 집중이 끝나 있어서 기록에 담았어요. 오늘 기록과 화분에 반영했어요.`,
          ),
        ),
        h('div', { class: 'modal__footer modal__footer--center' }, closeBtn, viewBtn),
      );
      recoveryDialog = dialog;
      dialog.addEventListener('close', () => {
        recoveryDialog = null;
        controller.dismissRecovery();
        if (mounted) refreshHeaderAndHud();
      });
      mountDialog(dialog);
      viewBtn.focus();
      return;
    }

    dialog.append(
      h(
        'div',
        { class: 'modal__header modal__header--center' },
        h('div', { class: 'completion-badge', 'aria-hidden': 'true' }, icon('clock')),
        h('div', { class: 'modal__eyebrow' }, '타이머 정리'),
        h('h2', { id: 'recovery-title' }, '오래된 타이머를 정리했어요'),
        h(
          'p',
          { class: 'modal__subtitle' },
          '하루 넘게 지난 타이머라 기록하지 않고 비웠어요. 다시 집중해 볼까요?',
        ),
      ),
      h('div', { class: 'modal__footer modal__footer--center' }, closeBtn),
    );
    recoveryDialog = dialog;
    dialog.addEventListener('close', () => {
      recoveryDialog = null;
      controller.dismissRecovery();
    });
    mountDialog(dialog);
    closeBtn.focus();
  }

  function openEndDialog() {
    if (endDialog) return;
    const state = store.getState();
    const active = state.active;
    if (!active || (active.state !== 'focusing' && active.state !== 'paused')) return;
    const now = Date.now();
    const elapsed = focusElapsedMs(active, now);
    const recordable = isManualEndRecordable(active, now);

    const dialog = createDialog('modal--confirm');
    dialog.setAttribute('aria-labelledby', 'end-title');

    const keepBtn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn-pulse' },
      iconLabel('play', '계속 공부'),
    );
    keepBtn.addEventListener('click', () => dialog.close());

    const endBtn = h(
      'button',
      { type: 'button', class: `btn ${recordable ? 'btn--outline' : 'btn--danger-ghost'}` },
      iconLabel(recordable ? 'check' : 'stop', recordable ? '기록하고 마치기' : '그만하기'),
    );
    endBtn.addEventListener('click', () => {
      controller.confirmEndFocus();
      dialog.close();
    });

    dialog.append(
      h(
        'div',
        { class: 'modal__header' },
        h('div', { class: 'modal__eyebrow' }, icon('stop'), h('span', {}, '여기까지')),
        h('h2', { id: 'end-title' }, '여기까지 할까요?'),
        h(
          'p',
          { class: 'modal__subtitle' },
          recordable
            ? `지금까지 ${formatDurationKo(elapsed)} 집중했어요. 계획의 절반을 넘겼으니 기록하고 마칠 수 있어요. 완료 블록이 아닌 '기록'으로 남아요.`
            : `지금까지 ${formatDurationKo(elapsed)} 집중했어요. 계획의 절반을 채우지 못하면 기록되지 않아요. 이어서 해 볼까요?`,
        ),
      ),
      h('div', { class: 'modal__footer' }, endBtn, keepBtn),
    );
    endDialog = dialog;
    dialog.addEventListener('close', () => {
      if (endDialog === dialog) endDialog = null;
    });
    mountDialog(dialog);
    keepBtn.focus();
  }

  // ---------- 상태 변화 반영 ----------
  const stageRelevant = (a: AppState, b: AppState): boolean =>
    a.profile !== b.profile ||
    a.active !== b.active ||
    a.garden !== b.garden ||
    a.sessions !== b.sessions ||
    a.settings !== b.settings ||
    a.goal !== b.goal ||
    a.room !== b.room ||
    a.webglIssue !== b.webglIssue;

  // 방 반응(집중 시작·휴식·응원)을 새로 받으면 해당 좌석 위에 3초 말풍선을 띄운다
  const seenReactions = new Set<string>();
  let reactionsReady = false;
  function handleReactionFeed(state: AppState): void {
    const room = state.room;
    if (!room) {
      seenReactions.clear();
      reactionsReady = false;
      return;
    }
    const now = Date.now();
    if (!reactionsReady) {
      if (room.reactions.length === 0) return;
      reactionsReady = true;
      for (const reaction of room.reactions) {
        const fresh = reaction.createdAt > 0 && now - reaction.createdAt < 2500;
        if (!fresh) seenReactions.add(reaction.id);
      }
    }
    for (const reaction of room.reactions) {
      if (seenReactions.has(reaction.id)) continue;
      seenReactions.add(reaction.id);
      if (room.connection !== 'online') continue;
      if (reaction.createdAt > 0 && now - reaction.createdAt > 8000) continue;
      const seatId =
        reaction.uid === room.myUid
          ? (state.profile?.seatId ?? null)
          : (room.peers.find((peer) => peer.uid === reaction.uid)?.seatId ?? null);
      if (!seatId) continue;
      const label = `${REACTION_LABELS[reaction.kind]}!`;
      if (sceneHandle) sceneHandle.showReaction(seatId, label);
      else gridHandle?.showReaction(seatId, label);
    }
    if (seenReactions.size > 200) {
      seenReactions.clear();
      for (const reaction of room.reactions.slice(-20)) seenReactions.add(reaction.id);
    }
  }

  const unsubscribe = store.subscribe((state, prev) => {
    if (!mounted) return;
    if (stageRelevant(state, prev)) syncStage();
    refreshHeaderAndHud();
    handleReactionFeed(state);
    if (state.completion && !prev.completion) {
      openCompletionDialog(state.completion);
      if (sceneHandle && !effectiveReducedMotion(state)) sceneHandle.cheer();
      if (toScenePeers(buildSeatOccupants(state, Date.now())).some((p) => p.isVirtual)) {
        showCheer();
      }
    }
    if (state.recovery && !prev.recovery) openRecoveryDialog(state.recovery);
  });

  const onResetView = () => sceneHandle?.resetView();
  const onGlobalEndRequest = () => openEndDialog();
  window.addEventListener('mogaksil:reset-view', onResetView);
  window.addEventListener('mogaksil:end-request', onGlobalEndRequest);

  const onMotionChange = () => {
    if (!mounted) return;
    if (sceneHandle) sceneHandle.update(buildSceneVm());
  };
  motionQuery.addEventListener('change', onMotionChange);

  const peerTimer = window.setInterval(() => {
    if (!mounted) return;
    const now = Date.now();
    refreshHeader(now);
    if (gridHandle) gridHandle.tick(now);
    if (sceneHandle) sceneHandle.update(buildSceneVm(store.getState(), now));
  }, 1000);

  // 첫 상태 반영
  syncStage();
  refreshHeaderAndHud();
  const initial = store.getState();
  if (initial.recovery) openRecoveryDialog(initial.recovery);
  if (initial.completion) openCompletionDialog(initial.completion);

  return () => {
    mounted = false;
    unsubscribe();
    window.removeEventListener('mogaksil:reset-view', onResetView);
    window.removeEventListener('mogaksil:end-request', onGlobalEndRequest);
    window.clearTimeout(cheerTimer);
    motionQuery.removeEventListener('change', onMotionChange);
    window.clearInterval(peerTimer);
    for (const dlg of [completionDialog, recoveryDialog, endDialog]) {
      if (dlg?.open) dlg.close();
    }
    disposeScene();
    destroyGrid();
    hud.destroy();
    root.replaceChildren();
  };
}
