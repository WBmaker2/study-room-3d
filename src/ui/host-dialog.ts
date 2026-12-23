import type { AppController } from '../app/controller';
import { roomManager } from '../app/room';
import { seatLabel } from '../domain/seats';
import { daySummary } from '../domain/sessions';
import { localDate } from '../domain/timer';
import { createDialog, mountDialog } from './dialogs';
import { copyText, h, icon, iconLabel } from './dom';

function peerStatusLabel(status: string): string {
  if (status === 'focusing') return '집중 중';
  if (status === 'break') return '휴식 중';
  return '자리 비움';
}

/** 방장(교사) 화면: 코드·QR·참여 인원·오늘 함께한 시간·익명 보기·잠금·방 닫기 */
export function openHostDialog(controller: AppController): void {
  const initialState = controller.store.getState();
  const initialRoom = initialState.room;
  if (!initialRoom || initialRoom.meta.hostUid !== initialRoom.myUid) return;

  const previous = document.getElementById('host-dialog');
  if (previous instanceof HTMLDialogElement) {
    previous.close();
    previous.remove();
  }

  const dialog = createDialog('modal--host');
  dialog.id = 'host-dialog';
  dialog.setAttribute('aria-labelledby', 'host-title');

  const code = initialRoom.code;
  const linkUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;

  const statusEl = h('p', { class: 'form-status', role: 'status', 'aria-live': 'polite' });
  const countEl = h('strong', {}, '참여 1명 / 최대 24명');
  const totalEl = h('strong', {}, '0분');
  const lockStateEl = h('strong', {}, '열림');
  const nameEl = h('h2', { id: 'host-title' }, initialRoom.meta.name);

  const copyBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('copy', '입장 링크 복사'),
  );
  copyBtn.addEventListener('click', () => {
    void copyText(linkUrl).then((ok) => {
      statusEl.textContent = ok
        ? '입장 링크를 복사했어요. 학생들에게 붙여넣어 주세요.'
        : '복사하지 못했어요. 방 코드를 직접 알려 주세요.';
    });
  });

  const qrCanvas = h('canvas', {
    class: 'host-qr',
    width: 220,
    height: 220,
    role: 'img',
    'aria-label': `방 ${code} 입장 QR 코드`,
  });
  const qrFallback = h(
    'p',
    { class: 'field__hint host-qr__fallback', hidden: true },
    'QR을 만들지 못했어요. 방 코드나 입장 링크를 알려 주세요.',
  );
  void import('qrcode')
    .then((mod) => {
      const qr = (mod as unknown as { default?: typeof mod }).default ?? mod;
      return qr.toCanvas(qrCanvas, linkUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#2f3327', light: '#efe4d0' },
      });
    })
    .catch(() => {
      qrCanvas.hidden = true;
      qrFallback.hidden = false;
    });

  const participantsEl = h('ul', { class: 'host-participants' });
  const anonInput = h('input', { id: 'host-anon', type: 'checkbox', class: 'checkbox' });
  let anonymize = false;

  const lockBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline' },
    iconLabel('lock', '방 잠금'),
  );
  lockBtn.addEventListener('click', () => {
    const room = controller.store.getState().room;
    if (!room) return;
    void roomManager.setLocked(!room.meta.locked);
  });

  const closeRoomBtn = h(
    'button',
    { type: 'button', class: 'btn btn--danger-ghost' },
    iconLabel('trash', '방 닫기'),
  );
  closeRoomBtn.addEventListener('click', () => {
    const confirm = createDialog('modal--confirm');
    confirm.setAttribute('aria-labelledby', 'host-close-title');
    const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '취소');
    cancelBtn.addEventListener('click', () => confirm.close());
    const confirmBtn = h(
      'button',
      { type: 'button', class: 'btn btn--danger' },
      iconLabel('trash', '방 닫기'),
    );
    confirmBtn.addEventListener('click', () => {
      confirm.close();
      dialog.close();
      void roomManager.closeRoom();
    });
    confirm.append(
      h(
        'div',
        { class: 'modal__header' },
        h('div', { class: 'modal__eyebrow' }, icon('trash'), h('span', {}, '방 닫기')),
        h('h2', { id: 'host-close-title' }, '방을 닫을까요?'),
        h(
          'p',
          { class: 'modal__subtitle' },
          '지금 함께 공부하는 친구들은 각자 혼자 모드로 이어서 공부해요. 방 코드와 좌석은 사라져요.',
        ),
      ),
      h('div', { class: 'modal__footer' }, cancelBtn, confirmBtn),
    );
    mountDialog(confirm);
    cancelBtn.focus();
  });

  const closeBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '닫기');
  closeBtn.addEventListener('click', () => dialog.close());

  anonInput.addEventListener('change', () => {
    anonymize = anonInput.checked;
    refresh();
  });

  function refresh(): void {
    const state = controller.store.getState();
    const room = state.room;
    if (!room || room.meta.hostUid !== room.myUid) {
      dialog.close();
      return;
    }
    nameEl.textContent = room.meta.name;
    const count = room.peers.length + 1;
    countEl.textContent = `참여 ${count}명 / 최대 24명`;
    const myToday = daySummary(state.sessions, localDate(Date.now())).focusMin;
    const total = myToday + room.peers.reduce((sum, peer) => sum + peer.todayFocusMin, 0);
    totalEl.textContent = `${total}분`;
    lockStateEl.textContent = room.meta.locked ? '잠김' : '열림';
    lockBtn.replaceChildren(iconLabel('lock', room.meta.locked ? '잠금 해제' : '방 잠금'));
    lockBtn.disabled = room.connection !== 'online';

    const everyone = [
      {
        uid: room.myUid,
        nickname: state.profile?.nickname ?? '나',
        isMe: true,
        seatId: state.profile?.seatId ?? '',
        statusLabel: '나 (방장)',
      },
      ...room.peers
        .slice()
        .sort((a, b) => a.uid.localeCompare(b.uid))
        .map((peer) => ({
          uid: peer.uid,
          nickname: peer.nickname,
          isMe: false,
          seatId: peer.seatId,
          statusLabel: peerStatusLabel(peer.status),
        })),
    ];
    const numbers = new Map<string, number>();
    everyone
      .slice()
      .sort((a, b) => a.uid.localeCompare(b.uid))
      .forEach((person, index) => numbers.set(person.uid, index + 1));

    participantsEl.replaceChildren();
    for (const person of everyone) {
      const display = anonymize
        ? `참여자 ${numbers.get(person.uid) ?? 0}${person.isMe ? ' (나)' : ''}`
        : `${person.nickname}${person.isMe ? ' (나)' : ''}`;
      const seat = person.seatId ? seatLabel(person.seatId) : '';
      participantsEl.append(
        h(
          'li',
          { class: 'host-participant' },
          h('span', { class: 'host-participant__name' }, display),
          h('span', { class: 'host-participant__meta' }, `${seat} · ${person.statusLabel}`),
        ),
      );
    }
  }

  const infoGrid = h(
    'div',
    { class: 'room-info host-info' },
    h('div', { class: 'room-info__item' }, h('span', {}, '참여 인원'), countEl),
    h('div', { class: 'room-info__item' }, h('span', {}, '오늘 함께한 집중'), totalEl),
    h('div', { class: 'room-info__item' }, h('span', {}, '방 상태'), lockStateEl),
  );

  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('qr'), h('span', {}, '교사·방장 화면')),
      nameEl,
      h(
        'p',
        { class: 'modal__subtitle' },
        '칠판에 띄우거나 학생들에게 코드·QR을 보여 주세요. 개인별 순위는 보여 주지 않아요.',
      ),
    ),
    h(
      'div',
      { class: 'modal__body' },
      h(
        'div',
        { class: 'host-code-box' },
        h('p', { class: 'host-code-label' }, '방 코드'),
        h('p', { class: 'host-code' }, code),
        h('div', { class: 'host-qr-wrap' }, qrCanvas, qrFallback),
        h('div', { class: 'host-code-actions' }, copyBtn),
      ),
      infoGrid,
      h(
        'section',
        { class: 'host-people', 'aria-labelledby': 'host-people-title' },
        h('h3', { id: 'host-people-title' }, '함께 있는 사람'),
        h(
          'label',
          { class: 'check-row check-row--inline', for: 'host-anon' },
          anonInput,
          h('span', {}, '닉네임 익명 번호로 보기', h('small', {}, '이 기기 화면에서만 번호로 바꿔 보여요.')),
        ),
        participantsEl,
      ),
      statusEl,
      h(
        'p',
        { class: 'field__hint' },
        `링크: ${linkUrl}`,
      ),
    ),
    h('div', { class: 'modal__footer' }, closeRoomBtn, h('span', { class: 'spacer' }), lockBtn, closeBtn),
  );

  const unsubscribe = controller.store.subscribe(() => refresh());
  dialog.addEventListener('close', () => unsubscribe(), { once: true });

  refresh();
  mountDialog(dialog);
  closeBtn.focus();
}
