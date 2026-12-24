import type { AppController } from '../app/controller';
import { exportBackupFile, openImportBackupDialog } from './backup-dialogs';
import { createDialog, mountDialog } from './dialogs';
import { h, icon } from './dom';
import { openGoalDialog } from './goal-dialog';
import { openProjectorDialog } from './projector';
import { openHostDialog } from './host-dialog';
import { openRoomDialog } from './room-dialogs';
import { openSeatDialog } from './seat-dialog';
import { openSettingsDialog } from './settings';
import { openStatsDialog } from './stats';
import { openUpdateLogDialog } from './update-log';

type Command = {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void;
};

function currentThemeIsDark(): boolean {
  return document.documentElement.dataset.theme === 'dark';
}

function buildCommands(controller: AppController): Command[] {
  const state = controller.store.getState();
  const active = state.active;
  const commands: Command[] = [];

  if (!active) {
    commands.push({
      id: 'start',
      label: `집중 시작 (${state.settings.focusMin}분)`,
      hint: 'Space',
      keywords: 'start focus 시작',
      run: () => controller.startFocus(),
    });
  } else if (active.state === 'focusing') {
    commands.push({
      id: 'pause',
      label: '일시정지',
      hint: 'Space',
      keywords: 'pause 일시정지',
      run: () => controller.pauseTimer(),
    });
  } else if (active.state === 'paused') {
    commands.push({
      id: 'resume',
      label: '계속하기',
      hint: 'Space',
      keywords: 'resume 계속',
      run: () => controller.resumeTimer(),
    });
  } else if (active.state === 'break') {
    commands.push({
      id: 'pause-break',
      label: '휴식 일시정지',
      hint: 'Space',
      keywords: 'break pause 휴식',
      run: () => controller.pauseTimer(),
    });
  } else {
    commands.push({
      id: 'resume-break',
      label: '휴식 계속하기',
      hint: 'Space',
      keywords: 'break resume 휴식',
      run: () => controller.resumeTimer(),
    });
  }

  if (active && (active.state === 'focusing' || active.state === 'paused')) {
    commands.push({
      id: 'end',
      label: '여기까지 — 지금 타이머 마치기',
      keywords: 'end stop manual 수동 종료',
      run: () => window.dispatchEvent(new CustomEvent('mogaksil:end-request')),
    });
  }
  commands.push(
    {
      id: 'stats',
      label: '기록과 성장 열기',
      keywords: 'stats 기록 성장 리포트',
      run: () => openStatsDialog(controller),
    },
    {
      id: 'goal',
      label: state.goal ? '오늘의 목표 고치기' : '오늘의 목표 적기',
      keywords: 'goal 목표 칠판',
      run: () => openGoalDialog(controller),
    },
    ...(state.access.mode === 'guest' && !state.room
      ? []
      : [
          {
            id: 'room',
            label: state.room ? '방 상태 보기' : '함께 공부할 방 만들기·입장',
            keywords: 'room 방 코드 함께 실시간 초대',
            run: () => openRoomDialog(controller),
          },
        ]),
    ...(state.room && state.room.meta.hostUid === state.room.myUid
      ? [
          {
            id: 'host',
            label: '교사(방장) 화면 열기',
            keywords: 'host 교사 방장 코드 QR',
            run: () => openHostDialog(controller),
          },
        ]
      : []),
    {
      id: 'seat',
      label: '자리 바꾸기',
      keywords: 'seat 자리 좌석',
      run: () => openSeatDialog(controller),
    },
    {
      id: 'projector',
      label: '발표 모드 열기',
      keywords: 'projector 발표 전체화면',
      run: () => openProjectorDialog(controller),
    },
    {
      id: 'view',
      label: state.profile?.viewMode === '3d' ? '2D 보기로 전환' : '3D 보기로 전환',
      keywords: 'view 3d 2d 보기',
      run: () => controller.setViewMode(state.profile?.viewMode === '3d' ? '2d' : '3d'),
    },
    {
      id: 'theme',
      label: currentThemeIsDark() ? '밝은 테마로 바꾸기' : '저조도(다크) 테마로 바꾸기',
      keywords: 'theme 다크 밝은 테마 야간',
      run: () => controller.updateSettings({ theme: currentThemeIsDark() ? 'light' : 'dark' }),
    },
    {
      id: 'settings',
      label: '설정 열기',
      keywords: 'settings 설정',
      run: () => openSettingsDialog(controller),
    },
    {
      id: 'export',
      label: '백업 파일 내보내기',
      keywords: 'backup export 저장 백업',
      run: () => exportBackupFile(controller),
    },
    {
      id: 'import',
      label: '기록 불러오기',
      keywords: 'backup import 불러오기 복원',
      run: () => openImportBackupDialog(controller),
    },
    {
      id: 'updates',
      label: '업데이트 내역 보기',
      keywords: 'updates 변경 기록',
      run: () => openUpdateLogDialog(),
    },
  );
  return commands;
}

/** 명령 팔레트: 검색해서 타이머·기록·설정·도구를 키보드로 실행한다. */
export function openCommandPalette(controller: AppController): void {
  if (!controller.store.getState().profile) return;
  const previous = document.getElementById('command-palette');
  if (previous instanceof HTMLDialogElement) {
    previous.close();
    previous.remove();
  }

  const dialog = createDialog('modal--palette');
  dialog.id = 'command-palette';
  dialog.setAttribute('aria-labelledby', 'palette-title');

  const input = h('input', {
    id: 'palette-input',
    class: 'palette__input',
    type: 'text',
    placeholder: '할 일을 고르거나 검색하세요',
    autocomplete: 'off',
    'aria-label': '명령 검색',
    'aria-controls': 'palette-list',
    'aria-expanded': 'true',
    role: 'combobox',
    'aria-autocomplete': 'list',
  });
  const list = h('div', { id: 'palette-list', class: 'palette__list', role: 'listbox', 'aria-label': '명령 목록' });
  const empty = h('p', { class: 'palette__empty', hidden: true }, '찾는 명령이 없어요. 다른 낱말로 검색해 보세요.');
  const commands = buildCommands(controller);

  const closeAndRun = (command: Command) => {
    dialog.close();
    command.run();
  };

  const render = () => {
    const q = input.value.trim().toLowerCase();
    const filtered = commands.filter((cmd) => {
      if (!q) return true;
      return `${cmd.label} ${cmd.keywords ?? ''}`.toLowerCase().includes(q);
    });
    list.replaceChildren();
    filtered.forEach((cmd, index) => {
      const item = h(
        'button',
        {
          type: 'button',
          class: `palette__item${index === 0 ? ' is-active' : ''}`,
          role: 'option',
          id: `palette-item-${cmd.id}`,
          'aria-selected': index === 0 ? 'true' : 'false',
        },
        h('span', { class: 'palette__label' }, cmd.label),
        cmd.hint ? h('kbd', { class: 'palette__kbd' }, cmd.hint) : null,
      );
      item.addEventListener('click', () => closeAndRun(cmd));
      item.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const items = [...list.querySelectorAll<HTMLButtonElement>('.palette__item')];
          const current = items.indexOf(item);
          const nextIndex =
            event.key === 'ArrowDown'
              ? (current + 1) % items.length
              : (current - 1 + items.length) % items.length;
          items[nextIndex]?.focus();
        } else if (event.key === 'Enter') {
          event.preventDefault();
          item.click();
        }
      });
      list.append(item);
    });
    empty.hidden = filtered.length > 0;
    const first = list.querySelector<HTMLButtonElement>('.palette__item');
    input.setAttribute('aria-activedescendant', first?.id ?? '');
  };

  input.addEventListener('input', render);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.querySelector<HTMLButtonElement>('.palette__item')?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      list.querySelector<HTMLButtonElement>('.palette__item')?.click();
    }
  });

  dialog.append(
    h(
      'div',
      { class: 'palette__head' },
      h('h2', { id: 'palette-title', class: 'sr-only' }, '명령 팔레트'),
      icon('search'),
      input,
      h('kbd', { class: 'palette__kbd palette__esc' }, 'Esc'),
    ),
    h('div', { class: 'palette__body' }, list, empty),
    h(
      'p',
      { class: 'palette__foot' },
      'Space 시작·일시정지 · R 3D 시점 초기화 · Ctrl/⌘+K 또는 ? 명령 팔레트 · Esc 닫기',
    ),
  );

  mountDialog(dialog);
  render();
  input.focus();
}

/**
 * 전역 단축키. 입력칸·모달 안에서는 가로채지 않는다.
 * - Ctrl/⌘+K, ?: 명령 팔레트
 * - Space: 집중 시작 / 일시정지 / 계속하기 (버튼·링크가 포커스일 때는 기본 동작에 맡김)
 * - R: 3D 시점 초기화
 */
export function initGlobalShortcuts(controller: AppController): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (!controller.store.getState().profile) return;
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    const typing =
      tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable === true;
    const dialogOpen = Boolean(document.querySelector('dialog[open]'));

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      if (typing) return;
      event.preventDefault();
      openCommandPalette(controller);
      return;
    }
    if (typing || dialogOpen || event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === '?') {
      event.preventDefault();
      openCommandPalette(controller);
      return;
    }
    if (event.code === 'Space' || event.key === ' ') {
      if (target && ['BUTTON', 'A', 'SUMMARY'].includes(tag)) return;
      event.preventDefault();
      const active = controller.store.getState().active;
      if (!active) controller.startFocus();
      else if (active.state === 'focusing' || active.state === 'break') controller.pauseTimer();
      else controller.resumeTimer();
      return;
    }
    if (event.key === 'r' || event.key === 'R') {
      if (controller.store.getState().profile?.viewMode === '3d') {
        window.dispatchEvent(new CustomEvent('mogaksil:reset-view'));
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
