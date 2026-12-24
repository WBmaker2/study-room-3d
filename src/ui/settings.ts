import type { AppController } from '../app/controller';
import { buildDiagnosticReport } from '../app/diagnostics';
import { wakeLockSupported } from '../app/wake-lock';
import { notificationsSupported, requestNotificationPermission } from '../app/notify';
import { SOUND_OPTIONS } from '../audio/sounds';
import {
  ACCESSORY_LABELS,
  ROOM_THEME_LABELS,
  THEME_LABELS,
  type AccessoryId,
  type FontScale,
  type RoomTheme,
  type SoundId,
  type ThemeMode,
  type TimerSettings,
  type ViewMode,
} from '../domain/types';
import { createDialog, mountDialog } from './dialogs';
import { copyText, h, icon, iconLabel } from './dom';
import { exportBackupFile, openImportBackupDialog, openRecordCodeDialog } from './backup-dialogs';
import { openUpdateLogDialog } from './update-log';

function numberField(
  id: string,
  label: string,
  value: number,
  min: number,
  max: number,
  hint: string,
): { wrap: HTMLElement; input: HTMLInputElement } {
  const input = h('input', {
    id,
    class: 'input input--number',
    type: 'number',
    inputmode: 'numeric',
    min,
    max,
    step: 1,
    value,
  });
  const wrap = h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label),
    input,
    h('p', { class: 'field__hint' }, hint),
  );
  return { wrap, input };
}

function selectField(
  id: string,
  label: string,
  options: Array<{ value: string; label: string }>,
  value: string,
  hint?: string,
): { wrap: HTMLElement; select: HTMLSelectElement } {
  const select = h('select', { id, class: 'input' });
  for (const option of options) {
    const node = h('option', { value: option.value }, option.label);
    if (option.value === value) node.selected = true;
    select.append(node);
  }
  const wrap = h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label),
    select,
    hint ? h('p', { class: 'field__hint' }, hint) : null,
  );
  return { wrap, select };
}

const clampNumber = (raw: string, min: number, max: number, fallback: number): number => {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export function openSettingsDialog(controller: AppController): void {
  const state = controller.store.getState();
  const settings = state.settings;
  const profile = state.profile;
  const webglUnsupported = state.webglIssue === 'unsupported';
  const notifySupported = notificationsSupported();
  const awakeSupported = wakeLockSupported();

  // --- 타이머 ---
  const focus = numberField(
    'set-focus',
    '집중 시간',
    settings.focusMin,
    5,
    90,
    '5~90분 · 타이머 바의 25분·50분 버튼으로도 바꿀 수 있어요.',
  );
  const shortBreak = numberField('set-break', '짧은 휴식', settings.breakMin, 1, 30, '1~30분');
  const longBreak = numberField(
    'set-long-break',
    '긴 휴식',
    settings.longBreakMin,
    1,
    30,
    '1~30분',
  );
  const weeklyGoal = numberField(
    'set-weekly-goal',
    '주간 목표(블록)',
    settings.weeklyGoalBlocks,
    1,
    50,
    '월요일 시작 · 완료 블록 기준 (1~50)',
  );

  // --- 소리 ---
  const soundSelect = h('select', { id: 'set-sound', class: 'input' });
  for (const option of SOUND_OPTIONS) {
    const opt = h('option', { value: option.id }, option.label);
    if (option.id === settings.soundId) opt.selected = true;
    soundSelect.append(opt);
  }
  const soundHint = h(
    'p',
    { class: 'field__hint', id: 'set-sound-hint' },
    SOUND_OPTIONS.find((o) => o.id === settings.soundId)?.hint ?? '',
  );
  soundSelect.addEventListener('change', () => {
    soundHint.textContent = SOUND_OPTIONS.find((o) => o.id === soundSelect.value)?.hint ?? '';
    syncVolume();
  });

  const previewBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('sound', '미리듣기'),
  );
  const soundRow = h('div', { class: 'sound-row' }, soundSelect, previewBtn);

  const volumeValue = h(
    'output',
    { class: 'range__value', for: 'set-volume', id: 'set-volume-out' },
    `${Math.round(settings.volume * 100)}%`,
  );
  const volume = h('input', {
    id: 'set-volume',
    class: 'range',
    type: 'range',
    min: 0,
    max: 100,
    step: 5,
    value: Math.round(settings.volume * 100),
    'aria-describedby': 'set-volume-out',
  });
  const volumeRow = h('div', { class: 'range-row' }, volume, volumeValue);
  const syncVolume = () => {
    volumeValue.textContent = `${volume.value}%`;
    const none = soundSelect.value === 'none';
    volume.disabled = none;
    previewBtn.disabled = none;
  };
  volume.addEventListener('input', syncVolume);
  previewBtn.addEventListener('click', () => {
    const soundId = soundSelect.value as SoundId;
    if (soundId === 'none') return;
    controller.previewSound(soundId, Number(volume.value) / 100);
  });

  // --- 화면과 움직임 ---
  const reducedMotion = h('input', {
    id: 'set-motion',
    type: 'checkbox',
    class: 'checkbox',
    checked: settings.reducedMotion,
  });

  const theme = selectField(
    'set-theme',
    '화면 테마',
    (Object.keys(THEME_LABELS) as ThemeMode[]).map((id) => ({ value: id, label: THEME_LABELS[id] })),
    settings.theme,
  );

  const roomTheme = selectField(
    'set-room-theme',
    '3D 교실 분위기',
    (Object.keys(ROOM_THEME_LABELS) as RoomTheme[]).map((id) => ({
      value: id,
      label: ROOM_THEME_LABELS[id],
    })),
    settings.roomTheme,
    '시간대에 따라 아침·낮·저녁·밤 조명이 바뀌고, 빗소리를 고르면 창밖에 비가 내려요.',
  );

  const accessory = selectField(
    'set-accessory',
    '아바타 꾸미기',
    ACCESSORY_LABELS.map((label, index) => ({ value: String(index), label })),
    String(profile?.accessory ?? 0),
  );

  const fontScale = selectField(
    'set-font',
    '글자 크기',
    [
      { value: 'normal', label: '보통' },
      { value: 'large', label: '크게' },
    ],
    settings.fontScale,
  );

  const highContrast = h('input', {
    id: 'set-contrast',
    type: 'checkbox',
    class: 'checkbox',
    checked: settings.highContrast,
  });

  const notifications = h('input', {
    id: 'set-notify',
    type: 'checkbox',
    class: 'checkbox',
    checked: settings.notifications && notifySupported,
    disabled: !notifySupported,
  });
  const keepAwake = h('input', {
    id: 'set-awake',
    type: 'checkbox',
    class: 'checkbox',
    checked: settings.keepAwake && awakeSupported,
    disabled: !awakeSupported,
  });

  const viewName = 'set-view';
  const viewOptions: Array<{
    mode: ViewMode;
    label: string;
    icon: 'cube' | 'grid';
    disabled?: boolean;
  }> = [
    { mode: '3d', label: '3D 교실', icon: 'cube', disabled: webglUnsupported },
    { mode: '2d', label: '2D 보기', icon: 'grid' },
  ];
  const viewRow = h('div', { class: 'view-choice', role: 'radiogroup', 'aria-label': '보기 방식' });
  for (const opt of viewOptions) {
    const input = h('input', {
      type: 'radio',
      name: viewName,
      value: opt.mode,
      id: `set-view-${opt.mode}`,
      class: 'sr-only',
      checked: profile?.viewMode === opt.mode,
      disabled: opt.disabled,
    });
    viewRow.append(
      h(
        'label',
        {
          class: `view-choice__item${opt.disabled ? ' view-choice__item--disabled' : ''}`,
          for: `set-view-${opt.mode}`,
        },
        input,
        icon(opt.icon),
        h('span', {}, opt.disabled ? `${opt.label} (이 기기에서는 쓸 수 없어요)` : opt.label),
      ),
    );
  }

  // --- 데이터 ---
  const dataStatus = h('p', { class: 'form-status', role: 'status', 'aria-live': 'polite' });

  const exportBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('download', '백업 파일 내보내기'),
  );
  exportBtn.addEventListener('click', () => {
    exportBackupFile(controller);
    dataStatus.textContent = '백업 파일을 내려받았어요. 소중히 보관해 주세요.';
  });

  const codeBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('code', '기록 코드 만들기'),
  );
  codeBtn.addEventListener('click', () => {
    controller.stopPreview();
    dialog.close();
    openRecordCodeDialog(controller);
  });

  const importBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('upload', '기록 불러오기'),
  );
  importBtn.addEventListener('click', () => {
    controller.stopPreview();
    dialog.close();
    openImportBackupDialog(controller);
  });

  const diagBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm' },
    iconLabel('copy', '진단 정보 복사'),
  );
  diagBtn.addEventListener('click', () => {
    const report = buildDiagnosticReport(controller.store.getState());
    void copyText(report).then((ok) => {
      dataStatus.textContent = ok
        ? '진단 정보를 복사했어요. 문제 신고 때 붙여넣어 주세요.'
        : '진단 정보를 복사하지 못했어요.';
    });
  });

  const updatesBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm' },
    iconLabel('history', '업데이트 내역'),
  );
  updatesBtn.addEventListener('click', () => openUpdateLogDialog());

  const resetBtn = h(
    'button',
    { type: 'button', class: 'btn btn--danger-ghost btn--sm' },
    iconLabel('trash', '데이터 초기화'),
  );
  resetBtn.addEventListener('click', () => openResetConfirm(controller, dialog));

  // --- 교사 계정(승인된 Google 로그인·학생 참여 모드 안내) ---
  const access = state.access;
  let accountSection: HTMLElement | null = null;
  if (access.mode === 'teacher') {
    const logoutBtn = h(
      'button',
      { type: 'button', class: 'btn btn--outline btn--sm' },
      iconLabel('close', '로그아웃'),
    );
    logoutBtn.addEventListener('click', () => {
      logoutBtn.disabled = true;
      void import('../auth/access-service')
        .then((svc) => svc.signOutCurrent())
        .catch(() => undefined)
        .finally(() => {
          try {
            sessionStorage.setItem('mogaksil:gate-notice', '로그아웃했어요. 다시 로그인해 주세요.');
          } catch {
            // ignore
          }
          window.location.reload();
        });
    });
    const accountActions = h('div', { class: 'form-actions-inline' });
    if (access.isAdmin) {
      const base = import.meta.env.BASE_URL || '/';
      const adminLink = h(
        'a',
        { class: 'btn btn--outline btn--sm', href: `${base}admin.html`, target: '_blank', rel: 'noopener' },
        iconLabel('gear', '관리자 페이지'),
      );
      accountActions.append(adminLink);
    }
    accountActions.append(logoutBtn);
    accountSection = h(
      'section',
      { class: 'form-section', 'aria-labelledby': 'settings-account-title' },
      h('h3', { id: 'settings-account-title' }, '교사 계정'),
      h(
        'p',
        { class: 'field__hint' },
        `${access.email ?? ''}${access.isAdmin ? ' (관리자)' : ''} 계정으로 로그인했어요. 관리자가 등록한 Google 계정만 모각실을 이용할 수 있어요.`,
      ),
      accountActions,
    );
  } else if (access.mode === 'guest') {
    accountSection = h(
      'section',
      { class: 'form-section', 'aria-labelledby': 'settings-account-title' },
      h('h3', { id: 'settings-account-title' }, '학생 참여 모드'),
      h(
        'p',
        { class: 'field__hint' },
        '방 코드 링크로 참여한 학생 모드예요. 선생님 계정으로 이용하려면 방 링크 없이 모각실 주소로 들어가 Google 로그인을 해 주세요.',
      ),
    );
  }

  const form = h(
    'form',
    { class: 'settings-form', novalidate: true },
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '타이머·목표'),
      h('div', { class: 'form-grid' }, focus.wrap, shortBreak.wrap, longBreak.wrap),
      h('div', { class: 'form-grid form-grid--2' }, weeklyGoal.wrap),
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '소리'),
      h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'set-sound' }, '배경 소리'), soundRow, soundHint),
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'field__label', for: 'set-volume' }, '볼륨'),
        volumeRow,
        h('p', { class: 'field__hint' }, '기본은 무음이에요. 미리듣기는 3초간 재생되고 원래 소리로 돌아와요.'),
      ),
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '화면과 움직임'),
      h('div', { class: 'form-grid' }, theme.wrap, fontScale.wrap, roomTheme.wrap),
      h(
        'label',
        { class: 'check-row', for: 'set-motion' },
        reducedMotion,
        h(
          'span',
          {},
          '모션 줄이기',
          h('small', {}, '아바타 움직임·화분 성장 애니메이션·펄스를 끕니다. 기기의 모션 줄이기 설정도 함께 적용돼요.'),
        ),
      ),
      h(
        'label',
        { class: 'check-row', for: 'set-contrast' },
        highContrast,
        h('span', {}, '고대비', h('small', {}, '테두리와 글자를 더 진하게 보여 줍니다.')),
      ),
      h('div', { class: 'form-grid form-grid--2' }, accessory.wrap),
      viewRow,
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '알림과 화면 켜짐'),
      h(
        'label',
        { class: `check-row${notifySupported ? '' : ' check-row--disabled'}`, for: 'set-notify' },
        notifications,
        h(
          'span',
          {},
          '집중·휴식이 끝나면 알림',
          h(
            'small',
            {},
            notifySupported
              ? '탭이 뒤에 있을 때만 알려요. 켤 때 브라우저 알림 권한을 한 번 여쭤요. 기본은 꺼짐이에요.'
              : '이 브라우저에서는 알림을 지원하지 않아요.',
          ),
        ),
      ),
      h(
        'label',
        { class: `check-row${awakeSupported ? '' : ' check-row--disabled'}`, for: 'set-awake' },
        keepAwake,
        h(
          'span',
          {},
          '집중·휴식 중 화면 꺼짐 방지',
          h(
            'small',
            {},
            awakeSupported
              ? '타이머가 도는 동안에만 화면을 켜 둬요. 탭이 뒤로 가면 자동으로 풀려요.'
              : '이 브라우저에서는 화면 켜짐 유지를 지원하지 않아요.',
          ),
        ),
      ),
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '데이터'),
      h(
        'p',
        { class: 'field__hint' },
        '기록은 이 브라우저에만 저장돼요. 기기를 바꾸거나 브라우저를 정리하기 전에 백업해 두세요. 날짜와 연속 일수는 기기 시간 기준이라, 기기 시간을 바꾸면 기록이 달라질 수 있어요.',
      ),
      h('div', { class: 'form-actions-inline' }, exportBtn, codeBtn, importBtn),
      dataStatus,
      h('div', { class: 'form-actions-inline' }, updatesBtn, diagBtn, resetBtn),
    ),
    ...(accountSection ? [accountSection] : []),
    h(
      'div',
      { class: 'modal__footer modal__footer--sticky' },
      (() => {
        const cancel = h('button', { type: 'button', class: 'btn btn--ghost' }, '닫기');
        cancel.addEventListener('click', () => dialog.close());
        return cancel;
      })(),
      h('button', { type: 'submit', class: 'btn btn--primary' }, iconLabel('check', '저장')),
    ),
  );

  const dialog = createDialog('modal--settings');
  dialog.setAttribute('aria-labelledby', 'settings-title');
  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('gear'), h('span', {}, '설정')),
      h('h2', { id: 'settings-title' }, '자습실 설정'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '타이머 길이와 소리, 화면 분위기와 접근성을 내 방식대로 맞춰요.',
      ),
    ),
    h('div', { class: 'modal__body' }, form),
  );

  dialog.addEventListener('close', () => controller.stopPreview(), { once: true });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const nextFocus = clampNumber(focus.input.value, 5, 90, settings.focusMin);
    const nextBreak = clampNumber(shortBreak.input.value, 1, 30, settings.breakMin);
    const nextLongBreak = clampNumber(longBreak.input.value, 1, 30, settings.longBreakMin);
    const nextWeekly = clampNumber(weeklyGoal.input.value, 1, 50, settings.weeklyGoalBlocks);
    const soundId = SOUND_OPTIONS.some((o) => o.id === soundSelect.value)
      ? (soundSelect.value as SoundId)
      : settings.soundId;
    const nextVolume = clampNumber(volume.value, 0, 100, Math.round(settings.volume * 100)) / 100;
    const themeValue = (Object.keys(THEME_LABELS) as ThemeMode[]).includes(
      theme.select.value as ThemeMode,
    )
      ? (theme.select.value as ThemeMode)
      : settings.theme;
    const roomThemeValue = (Object.keys(ROOM_THEME_LABELS) as RoomTheme[]).includes(
      roomTheme.select.value as RoomTheme,
    )
      ? (roomTheme.select.value as RoomTheme)
      : settings.roomTheme;
    const fontValue: FontScale = fontScale.select.value === 'large' ? 'large' : 'normal';

    let notifyBlocked = false;
    let notifyValue = notifySupported && notifications.checked;
    if (notifyValue) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        notifyBlocked = true;
        notifyValue = false;
        notifications.checked = false;
      }
    }

    const patch: Partial<TimerSettings> = {
      focusMin: nextFocus,
      breakMin: nextBreak,
      longBreakMin: nextLongBreak,
      weeklyGoalBlocks: nextWeekly,
      soundId,
      volume: nextVolume,
      reducedMotion: reducedMotion.checked,
      theme: themeValue,
      highContrast: highContrast.checked,
      fontScale: fontValue,
      roomTheme: roomThemeValue,
      notifications: notifyValue,
      keepAwake: awakeSupported && keepAwake.checked,
    };
    controller.updateSettings(patch);

    const accValue = Number(accessory.select.value);
    if (profile && (accValue === 0 || accValue === 1 || accValue === 2) && accValue !== profile.accessory) {
      controller.updateProfile({ accessory: accValue as AccessoryId });
    }

    const selectedView = viewRow.querySelector<HTMLInputElement>('input:checked')?.value as
      | ViewMode
      | undefined;
    if (selectedView && profile && selectedView !== profile.viewMode) {
      controller.setViewMode(selectedView);
    }
    dialog.close();
    controller.showToast(
      notifyBlocked ? '알림 권한이 허용되지 않아 알림은 꺼 두었어요.' : '설정을 저장했어요.',
    );
  });

  syncVolume();
  mountDialog(dialog);
}

function openResetConfirm(controller: AppController, settingsDialog: HTMLDialogElement): void {
  const confirm = createDialog('modal--confirm');
  confirm.setAttribute('aria-labelledby', 'reset-title');

  const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '취소');
  cancelBtn.addEventListener('click', () => confirm.close());

  const resetBtn = h(
    'button',
    { type: 'button', class: 'btn btn--danger' },
    iconLabel('trash', '초기화'),
  );
  resetBtn.addEventListener('click', () => {
    confirm.close();
    settingsDialog.close();
    controller.resetAll();
  });

  confirm.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('trash'), h('span', {}, '데이터 초기화')),
      h('h2', { id: 'reset-title' }, '정말 모두 지울까요?'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '집중 기록, 화분, 프로필, 설정이 이 기기에서 사라져요. 되돌릴 수 없어요.',
      ),
    ),
    h('div', { class: 'modal__footer' }, cancelBtn, resetBtn),
  );

  mountDialog(confirm);
  cancelBtn.focus();
}
