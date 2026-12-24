import type { AppController } from '../app/controller';
import { roomManager } from '../app/room';
import { normalizeRoomCode, validateRoomName, ROOM_NAME_MAX } from '../realtime/code';
import { createDialog, mountDialog } from './dialogs';
import { h, icon, iconLabel } from './dom';
import { openHostDialog } from './host-dialog';

function closeExisting(id: string): void {
  const previous = document.getElementById(id);
  if (previous instanceof HTMLDialogElement) {
    previous.close();
    previous.remove();
  }
}

/** 교실 상단의 '방' 버튼: 방 만들기·코드 입장·현재 방 상태를 한 대화상자에서 다룬다. */
export function openRoomDialog(controller: AppController): void {
  closeExisting('room-dialog');
  const state = controller.store.getState();
  const dialog = createDialog('modal--room');
  dialog.id = 'room-dialog';
  dialog.setAttribute('aria-labelledby', 'room-title');

  // 1) Firebase 설정이 없는 배포: 안내만
  if (!roomManager.isAvailable()) {
    const closeBtn = h('button', { type: 'button', class: 'btn btn--primary' }, iconLabel('check', '알겠어요'));
    closeBtn.addEventListener('click', () => dialog.close());
    dialog.append(
      h(
        'div',
        { class: 'modal__header' },
        h('div', { class: 'modal__eyebrow' }, icon('users'), h('span', {}, '함께 공부하기')),
        h('h2', { id: 'room-title' }, '지금은 혼자 모드로 공부해요'),
        h(
          'p',
          { class: 'modal__subtitle' },
          '이 배포에는 실시간 방 연결이 설정되어 있지 않아요. 타이머·기록·연습 친구는 이 기기에서 그대로 동작해요.',
        ),
      ),
      h(
        'div',
        { class: 'modal__body' },
        h(
          'p',
          { class: 'field__hint' },
          '실시간 방(방 코드·QR·함께 있는 친구의 상태·교사 화면)은 Firebase 설정을 넣어 배포하면 켜져요. 자세한 내용은 저장소의 docs/FIREBASE_BACKEND_PLAN.md를 참고해 주세요.',
        ),
      ),
      h('div', { class: 'modal__footer' }, closeBtn),
    );
    mountDialog(dialog);
    closeBtn.focus();
    return;
  }

  // 2) 이미 방에 있는 경우: 상태·나가기·교사 화면
  const existingRoom = state.room;
  if (existingRoom) {
    const isHost = existingRoom.meta.hostUid === existingRoom.myUid;
    const closeBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '닫기');
    closeBtn.addEventListener('click', () => dialog.close());
    const leaveBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--danger-ghost',
      },
      iconLabel('users', '방에서 나가기'),
    );
    leaveBtn.addEventListener('click', () => {
      void roomManager.leaveRoom().then(() => dialog.close());
    });
    const actions = h('div', { class: 'modal__footer' }, leaveBtn, closeBtn);
    if (isHost) {
      const hostBtn = h(
        'button',
        { type: 'button', class: 'btn btn--primary' },
        iconLabel('qr', '교사 화면 열기'),
      );
      hostBtn.addEventListener('click', () => {
        dialog.close();
        openHostDialog(controller);
      });
      actions.append(hostBtn);
    }
    dialog.append(
      h(
        'div',
        { class: 'modal__header' },
        h('div', { class: 'modal__eyebrow' }, icon('users'), h('span', {}, '함께 공부하는 방')),
        h('h2', { id: 'room-title' }, existingRoom.meta.name),
        h(
          'p',
          { class: 'modal__subtitle' },
          existingRoom.connection === 'online'
            ? '같은 방 친구들의 상태와 남은 시간이 조용히 함께 보여요.'
            : '연결이 끊겨 지금은 혼자 모드로 이어가고 있어요. 연결되면 다시 합류해요.',
        ),
      ),
      h(
        'div',
        { class: 'modal__body' },
        h(
          'div',
          { class: 'room-info' },
          h(
            'div',
            { class: 'room-info__item' },
            h('span', {}, '방 코드'),
            h('strong', { class: 'room-info__code' }, existingRoom.code),
          ),
          h(
            'div',
            { class: 'room-info__item' },
            h('span', {}, '참여 인원'),
            h('strong', {}, `${existingRoom.peers.length + 1}명`),
          ),
          h(
            'div',
            { class: 'room-info__item' },
            h('span', {}, '방 상태'),
            h('strong', {}, existingRoom.meta.locked ? '잠김' : '열림'),
          ),
        ),
        h(
          'p',
          { class: 'field__hint' },
          '방에 있는 동안에는 자리를 바꿀 수 없어요. 자리를 바꾸려면 방에서 나간 뒤 옮겨 주세요.',
        ),
      ),
      actions,
    );
    mountDialog(dialog);
    closeBtn.focus();
    return;
  }

  // 2.5) 학생 참여 모드에서 방이 없는 경우: 다시 링크로 들어오도록 안내
  const isGuest = state.access.mode === 'guest';
  if (isGuest) {
    const closeBtn = h('button', { type: 'button', class: 'btn btn--primary' }, iconLabel('check', '알겠어요'));
    closeBtn.addEventListener('click', () => dialog.close());
    dialog.append(
      h(
        'div',
        { class: 'modal__header' },
        h('div', { class: 'modal__eyebrow' }, icon('users'), h('span', {}, '학생 참여 모드')),
        h('h2', { id: 'room-title' }, '방 코드 링크로 참여해요'),
        h(
          'p',
          { class: 'modal__subtitle' },
          '방 코드 링크로 들어온 학생은 선생님이 연 방에만 참여할 수 있어요. 선생님이 공유한 링크로 다시 들어와 주세요.',
        ),
      ),
      h('div', { class: 'modal__footer' }, closeBtn),
    );
    mountDialog(dialog);
    closeBtn.focus();
    return;
  }

  // 3) 방 만들기 / 코드로 입장
  const nameInput = h('input', {
    id: 'room-name',
    class: 'input',
    type: 'text',
    maxlength: ROOM_NAME_MAX,
    placeholder: '예: 2학년 3반 시험기간 자습실',
    autocomplete: 'off',
  });
  const codeInput = h('input', {
    id: 'room-code',
    class: 'input input--code',
    type: 'text',
    maxlength: 6,
    placeholder: '예: 7K2M9Q',
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    inputmode: 'text',
  });
  let urlCode: string | null = null;
  try {
    const raw = new URLSearchParams(window.location.search).get('room');
    if (raw) {
      const normalized = normalizeRoomCode(raw);
      if (normalized.length === 6) urlCode = normalized;
    }
  } catch {
    // ignore
  }
  if (urlCode) codeInput.value = urlCode;

  const statusEl = h('p', { class: 'form-status', role: 'status', 'aria-live': 'polite' });
  const createBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary' },
    iconLabel('users', '방 만들기'),
  );
  const joinBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary' },
    iconLabel('lock', '코드로 입장하기'),
  );
  const closeBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '닫기');
  closeBtn.addEventListener('click', () => dialog.close());

  const setBusy = (busy: boolean) => {
    createBtn.disabled = busy;
    joinBtn.disabled = busy;
  };

  const create = () => {
    const checked = validateRoomName(nameInput.value);
    if (!checked.ok) {
      statusEl.textContent = checked.reason;
      nameInput.focus();
      return;
    }
    setBusy(true);
    statusEl.textContent = '방을 만드는 중…';
    void roomManager.createRoom(checked.value).then((result) => {
      setBusy(false);
      if (!result.ok) {
        statusEl.textContent = result.message;
        return;
      }
      dialog.close();
      openHostDialog(controller);
    });
  };

  const join = () => {
    const code = normalizeRoomCode(codeInput.value);
    codeInput.value = code;
    if (code.length !== 6) {
      statusEl.textContent = '6자리 방 코드를 입력해 주세요. (O·0·I·1은 쓰지 않아요)';
      codeInput.focus();
      return;
    }
    setBusy(true);
    statusEl.textContent = '방에 들어가는 중…';
    void roomManager.joinRoom(code).then((result) => {
      setBusy(false);
      if (!result.ok) {
        statusEl.textContent = result.message;
        codeInput.focus();
        return;
      }
      dialog.close();
    });
  };

  createBtn.addEventListener('click', create);
  joinBtn.addEventListener('click', join);
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      create();
    }
  });
  codeInput.addEventListener('input', () => {
    const cursorFriendly = normalizeRoomCode(codeInput.value);
    if (codeInput.value !== cursorFriendly) codeInput.value = cursorFriendly;
  });
  codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      join();
    }
  });

  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('users'), h('span', {}, '함께 공부하기')),
      h('h2', { id: 'room-title' }, '같은 교실에 조용히 함께 앉아요'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '방 코드만 알면 같은 3D 교실에 앉아 서로의 상태와 남은 시간을 볼 수 있어요. 자유 채팅은 없어요.',
      ),
    ),
    h(
      'div',
      { class: 'modal__body modal__body--flush' },
      h(
        'section',
        { class: 'room-section', 'aria-labelledby': 'room-create-title' },
        h('h3', { id: 'room-create-title' }, '방 만들기 (선생님·모임장)'),
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'room-name' }, '방 이름'), nameInput),
        h(
          'div',
          { class: 'room-section__actions' },
          createBtn,
          h('p', { class: 'field__hint' }, '만든 사람이 방장이 되어 코드·QR·잠금을 관리해요.'),
        ),
      ),
      h(
        'section',
        { class: 'room-section', 'aria-labelledby': 'room-join-title' },
        h('h3', { id: 'room-join-title' }, '방 코드로 입장 (학생)'),
        h(
          'div',
          { class: 'field' },
          h('label', { class: 'field__label', for: 'room-code' }, '6자리 방 코드'),
          codeInput,
        ),
        h(
          'div',
          { class: 'room-section__actions' },
          joinBtn,
          h('p', { class: 'field__hint' }, '최대 24명 · 익명으로 참여해요. 잠긴 방에는 들어갈 수 없어요.'),
        ),
      ),
      h('p', { class: 'form-status room-status', role: 'status', 'aria-live': 'polite' }, statusEl),
    ),
    h('div', { class: 'modal__footer' }, closeBtn),
  );

  mountDialog(dialog);
  (urlCode ? codeInput : nameInput).focus();
}
