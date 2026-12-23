import type { AppController } from '../app/controller';
import { buildSeatOccupants } from '../app/selectors';
import { allSeatIds, seatLabel } from '../domain/seats';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';

/** 4×6 자리 목록에서 빈 자리를 골라 옮겨 앉는다. 키보드만으로도 사용 가능. */
export function openSeatDialog(controller: AppController): void {
  const state = controller.store.getState();
  if (!state.profile) return;

  if (state.room) {
    const blocked = createDialog('modal--seat');
    blocked.setAttribute('aria-labelledby', 'seat-title');
    const okBtn = h('button', { type: 'button', class: 'btn btn--primary' }, iconLabel('check', '알겠어요'));
    okBtn.addEventListener('click', () => blocked.close());
    blocked.append(
      h(
        'div',
        { class: 'modal__header' },
        h('div', { class: 'modal__eyebrow' }, icon('chair'), h('span', {}, '자리 바꾸기')),
        h('h2', { id: 'seat-title' }, '방에 있는 동안에는 자리를 바꿀 수 없어요'),
        h(
          'p',
          { class: 'modal__subtitle' },
          '같은 방 친구들과 자리가 겹치지 않도록, 방에서 나간 뒤 빈 자리로 옮겨 주세요.',
        ),
      ),
      h('div', { class: 'modal__footer modal__footer--center' }, okBtn),
    );
    mountDialog(blocked);
    okBtn.focus();
    return;
  }

  const occupants = buildSeatOccupants(state, Date.now());

  const dialog = createDialog('modal--seat');
  dialog.setAttribute('aria-labelledby', 'seat-title');

  const grid = h('div', {
    class: 'seat-picker',
    role: 'group',
    'aria-label': '24개 자리 중 빈 자리 고르기',
  });

  for (const seatId of allSeatIds()) {
    const occ = occupants.get(seatId);
    const label = seatLabel(seatId);
    const stateText = occ?.isMe ? '내 자리' : occ ? occ.name : '빈 자리';
    const aria = occ?.isMe
      ? `${label} 내 자리 — 지금 앉아 있어요`
      : occ
        ? `${label} ${occ.name} ${occ.statusLabel} — 선택 불가`
        : `${label} 빈 자리 — 이 자리로 옮기기`;
    const btn = h(
      'button',
      {
        type: 'button',
        class: `seat-pick${occ?.isMe ? ' seat-pick--me' : ''}${occ ? ' seat-pick--taken' : ''}`,
        'aria-label': aria,
        disabled: Boolean(occ),
      },
      h('span', { class: 'seat-pick__seat' }, label),
      h('span', { class: 'seat-pick__state' }, stateText),
    );
    if (!occ) {
      btn.addEventListener('click', () => {
        controller.chooseSeat(seatId);
        dialog.close();
        controller.showToast(`${label} 자리로 옮겨 앉았어요.`);
      });
    }
    grid.append(btn);
  }

  const closeBtn = h('button', { type: 'button', class: 'btn btn--primary' }, iconLabel('check', '닫기'));
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('chair'), h('span', {}, '자리 바꾸기')),
      h('h2', { id: 'seat-title' }, '어느 자리에 앉을까요?'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '빈 자리를 고르면 바로 옮겨 앉아요. 3D에서는 빈 책상을 눌러도 옮길 수 있어요.',
      ),
    ),
    h('div', { class: 'modal__body' }, grid),
    h('div', { class: 'modal__footer modal__footer--center' }, closeBtn),
  );

  mountDialog(dialog);
  const firstEmpty = grid.querySelector<HTMLButtonElement>('button:not([disabled])');
  (firstEmpty ?? closeBtn).focus();
}
