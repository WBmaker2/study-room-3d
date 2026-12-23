import type { AppController } from '../app/controller';
import { currentGoal } from '../app/controller';
import { GOAL_MAX_LENGTH } from '../app/storage';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';

/** 오늘의 목표를 적는 대화상자. 빈 값으로 저장하면 목표를 지운다. */
export function openGoalDialog(controller: AppController): void {
  const state = controller.store.getState();
  const existing = currentGoal(state.goal, Date.now());

  const dialog = createDialog('modal--goal');
  dialog.setAttribute('aria-labelledby', 'goal-title');

  const input = h('input', {
    id: 'goal-input',
    name: 'goal',
    class: 'input',
    type: 'text',
    maxlength: GOAL_MAX_LENGTH,
    placeholder: '예: 수학 오답 노트 2장 끝내기',
    autocomplete: 'off',
    'aria-describedby': 'goal-hint',
    value: existing?.text ?? '',
  });

  const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '취소');
  cancelBtn.addEventListener('click', () => dialog.close());

  const submitBtn = h(
    'button',
    { type: 'submit', class: 'btn btn--primary' },
    iconLabel('pencil', '칠판에 쓰기'),
  );

  const form = h(
    'form',
    { class: 'goal-form', novalidate: true },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'goal-input' }, '오늘의 목표 한 줄'),
      input,
      h(
        'p',
        { id: 'goal-hint', class: 'field__hint' },
        `최대 ${GOAL_MAX_LENGTH}자 · 칠판에 적혀 오늘 하루 보여요. 비워 두면 기본 문구로 돌아가요.`,
      ),
    ),
    h(
      'div',
      { class: 'modal__footer' },
      existing
        ? (() => {
            const clearBtn = h(
              'button',
              { type: 'button', class: 'btn btn--danger-ghost btn--sm' },
              iconLabel('trash', '목표 지우기'),
            );
            clearBtn.addEventListener('click', () => {
              controller.setGoal('');
              dialog.close();
            });
            return clearBtn;
          })()
        : null,
      h('span', { class: 'spacer' }),
      cancelBtn,
      submitBtn,
    ),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    controller.setGoal(input.value);
    dialog.close();
  });

  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('target'), h('span', {}, '오늘의 목표')),
      h('h2', { id: 'goal-title' }, '오늘 무엇을 해 볼까요?'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '칠판에 한 줄로 적혀 3D 교실과 발표 모드에 오늘 내내 보여요.',
      ),
    ),
    h('div', { class: 'modal__body modal__body--flush' }, form),
  );

  mountDialog(dialog);
  input.focus();
  if (existing) input.select();
}
