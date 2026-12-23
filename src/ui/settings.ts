import type { AppController } from '../app/controller';
import type { SoundId, ViewMode } from '../domain/types';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';
import { openUpdateLogDialog } from './update-log';

const SOUND_OPTIONS: Array<{ id: SoundId; label: string }> = [
  { id: 'none', label: '무음' },
  { id: 'rain', label: '빗소리' },
  { id: 'library', label: '도서관' },
  { id: 'fire', label: '모닥불' },
];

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

  const soundSelect = h('select', { id: 'set-sound', class: 'input' });
  for (const option of SOUND_OPTIONS) {
    const opt = h('option', { value: option.id }, option.label);
    if (option.id === settings.soundId) opt.selected = true;
    soundSelect.append(opt);
  }

  const volumeValue = h('output', { class: 'range__value', for: 'set-volume' }, `${Math.round(settings.volume * 100)}%`);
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
  volume.id = 'set-volume';
  volumeValue.id = 'set-volume-out';
  const volumeRow = h(
    'div',
    { class: 'range-row' },
    volume,
    volumeValue,
  );
  const syncVolume = () => {
    volumeValue.textContent = `${volume.value}%`;
    volume.disabled = soundSelect.value === 'none';
  };
  soundSelect.addEventListener('change', syncVolume);
  volume.addEventListener('input', syncVolume);

  const reducedMotion = h('input', {
    id: 'set-motion',
    type: 'checkbox',
    class: 'checkbox',
    checked: settings.reducedMotion,
  });

  const viewName = 'set-view';
  const viewOptions: Array<{ mode: ViewMode; label: string; icon: 'cube' | 'grid'; disabled?: boolean }> = [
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
        { class: `view-choice__item${opt.disabled ? ' view-choice__item--disabled' : ''}`, for: `set-view-${opt.mode}` },
        input,
        icon(opt.icon),
        h('span', {}, opt.disabled ? `${opt.label} (이 기기에서는 쓸 수 없어요)` : opt.label),
      ),
    );
  }

  const form = h(
    'form',
    { class: 'settings-form', novalidate: true },
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '타이머'),
      h('div', { class: 'form-grid' }, focus.wrap, shortBreak.wrap, longBreak.wrap),
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '소리'),
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'field__label', for: 'set-sound' }, '배경 소리'),
        soundSelect,
        h('p', { class: 'field__hint' }, '기본은 무음이에요. 첫 선택 때만 소리를 내려받아요.'),
      ),
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'field__label', for: 'set-volume' }, '볼륨'),
        volumeRow,
      ),
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '화면과 움직임'),
      h(
        'label',
        { class: 'check-row', for: 'set-motion' },
        reducedMotion,
        h(
          'span',
          {},
          '모션 줄이기',
          h('small', {}, '아바타 움직임·화분 성장 애니메이션을 끕니다. 기기의 모션 줄이기 설정도 함께 적용돼요.'),
        ),
      ),
      viewRow,
    ),
    h(
      'section',
      { class: 'form-section' },
      h('h3', {}, '데이터'),
      h(
        'p',
        { class: 'field__hint' },
        '기록은 이 브라우저에만 저장돼요. 날짜와 연속 일수는 기기 시간 기준이라, 기기 시간을 바꾸면 기록이 달라질 수 있어요.',
      ),
      h(
        'div',
        { class: 'form-actions-inline' },
        (() => {
          const btn = h(
            'button',
            { type: 'button', class: 'btn btn--danger-ghost btn--sm' },
            iconLabel('trash', '데이터 초기화'),
          );
          btn.addEventListener('click', () => openResetConfirm(controller, dialog));
          return btn;
        })(),
        (() => {
          const btn = h(
            'button',
            { type: 'button', class: 'btn btn--ghost btn--sm' },
            iconLabel('history', '업데이트 내역'),
          );
          btn.addEventListener('click', () => openUpdateLogDialog());
          return btn;
        })(),
      ),
    ),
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
      h('p', { class: 'modal__subtitle' }, '타이머 길이와 소리, 화면 움직임을 내 방식대로 맞춰요.'),
    ),
    h('div', { class: 'modal__body' }, form),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const nextFocus = clampNumber(focus.input.value, 5, 90, settings.focusMin);
    const nextBreak = clampNumber(shortBreak.input.value, 1, 30, settings.breakMin);
    const nextLongBreak = clampNumber(longBreak.input.value, 1, 30, settings.longBreakMin);
    const soundId = SOUND_OPTIONS.some((o) => o.id === soundSelect.value)
      ? (soundSelect.value as SoundId)
      : settings.soundId;
    const nextVolume = clampNumber(volume.value, 0, 100, Math.round(settings.volume * 100)) / 100;

    controller.updateSettings({
      focusMin: nextFocus,
      breakMin: nextBreak,
      longBreakMin: nextLongBreak,
      soundId,
      volume: nextVolume,
      reducedMotion: reducedMotion.checked,
    });

    const selectedView = viewRow.querySelector<HTMLInputElement>('input:checked')?.value as
      | ViewMode
      | undefined;
    if (selectedView && profile && selectedView !== profile.viewMode) {
      controller.setViewMode(selectedView);
    }
    dialog.close();
    controller.showToast('설정을 저장했어요.');
  });

  syncVolume();
  mountDialog(dialog);
}

function openResetConfirm(controller: AppController, settingsDialog: HTMLDialogElement): void {
  const confirm = createDialog('modal--confirm');
  confirm.setAttribute('aria-labelledby', 'reset-title');

  const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '취소');
  cancelBtn.addEventListener('click', () => confirm.close());

  const resetBtn = h('button', { type: 'button', class: 'btn btn--danger' }, iconLabel('trash', '초기화'));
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
