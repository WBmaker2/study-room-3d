import updateLogRaw from '../../docs/UPDATELOG.md?raw';
import { formatDateKo, parseUpdateLog } from '../data/update-log';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';

/** docs/UPDATELOG.md를 읽어 날짜별 업데이트 내역 모달을 연다. */
export function openUpdateLogDialog(): void {
  const previous = document.getElementById('update-log-dialog');
  if (previous instanceof HTMLDialogElement) {
    previous.close();
    previous.remove();
  }

  const entries = parseUpdateLog(updateLogRaw);
  const dialog = createDialog('modal--updates');
  dialog.id = 'update-log-dialog';
  dialog.setAttribute('aria-labelledby', 'updates-title');

  const header = h(
    'div',
    { class: 'modal__header' },
    h(
      'div',
      { class: 'modal__eyebrow' },
      icon('history'),
      h('span', {}, '모각실이 자라 온 기록'),
    ),
    h('h2', { id: 'updates-title' }, '업데이트 내역'),
    h('p', { class: 'modal__subtitle' }, '처음 만든 날부터 지금까지의 기록이에요.'),
  );

  const body = h('div', { class: 'modal__body timeline-wrap' });
  if (entries.length === 0) {
    body.append(h('p', { class: 'empty-note' }, '아직 기록이 없어요.'));
  } else {
    const list = h('ol', { class: 'timeline' });
    for (const entry of entries) {
      const item = h('li', { class: 'timeline__item' });
      item.append(h('h3', { class: 'timeline__date' }, formatDateKo(entry.date)));
      const ul = h('ul', { class: 'timeline__list' });
      for (const update of entry.items) {
        const li = h('li', { class: 'timeline__entry' }, h('span', {}, update.text));
        if (update.children.length > 0) {
          const sub = h('ul', { class: 'timeline__sublist' });
          for (const child of update.children) sub.append(h('li', {}, child));
          li.append(h('details', { class: 'timeline__details' }, h('summary', {}, '자세히 보기'), sub));
        }
        ul.append(li);
      }
      item.append(ul);
      list.append(item);
    }
    body.append(list);
  }

  const closeBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary', autofocus: true },
    iconLabel('check', '닫기'),
  );
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.append(header, body, h('div', { class: 'modal__footer' }, closeBtn));
  mountDialog(dialog);
}
