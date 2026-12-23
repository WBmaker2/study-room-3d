import {
  backupFileName,
  buildBackup,
  encodeBackupCode,
  parseBackupText,
  type BackupData,
} from '../app/backup';
import type { AppController } from '../app/controller';
import { buildDiagnosticReport } from '../app/diagnostics';
import { createDialog, mountDialog } from './dialogs';
import { copyText, h, icon, iconLabel, triggerDownload } from './dom';

/** JSON 백업 파일로 내보낸다. */
export function exportBackupFile(controller: AppController): void {
  const state = controller.store.getState();
  const now = Date.now();
  const data = buildBackup(state, now);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  triggerDownload(blob, backupFileName(now));
  controller.showToast('백업 파일을 내려받았어요. 소중히 보관해 주세요.');
}

/** 기록 코드(gzip+base64url)를 만들어 복사할 수 있는 대화상자 */
export function openRecordCodeDialog(controller: AppController): void {
  const dialog = createDialog('modal--code');
  dialog.setAttribute('aria-labelledby', 'code-title');

  const area = h('textarea', {
    id: 'record-code',
    class: 'input textarea',
    rows: 5,
    readonly: true,
    'aria-label': '기록 코드',
    placeholder: '기록 코드를 만드는 중…',
  });

  const copyBtn = h(
    'button',
    { type: 'button', class: 'btn btn--primary', disabled: true },
    iconLabel('copy', '복사'),
  );
  const closeBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '닫기');
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('code'), h('span', {}, '기록 코드')),
      h('h2', { id: 'code-title' }, '한 줄 코드로 백업하기'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '기록 코드를 다른 기기의 [기록 코드로 불러오기]에 붙여넣으면 프로필·기록·설정이 그대로 옮겨져요. 코드를 아는 사람은 기록을 읽을 수 있어요.',
      ),
    ),
    h('div', { class: 'modal__body' }, h('div', { class: 'field' }, area)),
    h('div', { class: 'modal__footer' }, closeBtn, copyBtn),
  );

  const state = controller.store.getState();
  const data = buildBackup(state, Date.now());
  void encodeBackupCode(data)
    .then((code) => {
      area.value = code;
      copyBtn.disabled = false;
    })
    .catch(() => {
      area.value = '';
      area.placeholder = '기록 코드를 만들지 못했어요. 백업 파일로 내보내 주세요.';
    });

  copyBtn.addEventListener('click', () => {
    if (!area.value) return;
    void copyText(area.value).then((ok) => {
      controller.showToast(ok ? '기록 코드를 복사했어요.' : '복사하지 못했어요. 코드를 직접 선택해 복사해 주세요.');
      if (ok) dialog.close();
    });
  });

  mountDialog(dialog);
}

function openImportConfirm(controller: AppController, data: BackupData, onDone: () => void): void {
  const confirm = createDialog('modal--confirm');
  confirm.setAttribute('aria-labelledby', 'import-confirm-title');
  const nick = data.profile?.nickname ?? '없음';
  const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '취소');
  cancelBtn.addEventListener('click', () => confirm.close());
  const applyBtn = h('button', { type: 'button', class: 'btn btn--primary' }, iconLabel('upload', '덮어쓰기'));
  applyBtn.addEventListener('click', () => {
    confirm.close();
    onDone();
    controller.importBackup(data);
  });
  confirm.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('upload'), h('span', {}, '불러오기 확인')),
      h('h2', { id: 'import-confirm-title' }, '지금 기록을 덮어쓸까요?'),
      h(
        'p',
        { class: 'modal__subtitle' },
        `프로필 ${nick} · 세션 ${data.sessions.length}개 · 설정을 이 기기에 덮어써요. 지금 기기의 기록은 사라져요.`,
      ),
    ),
    h('div', { class: 'modal__footer modal__footer--center' }, cancelBtn, applyBtn),
  );
  mountDialog(confirm);
  cancelBtn.focus();
}

/** 기록 코드나 백업 JSON 파일·텍스트를 불러오는 대화상자 */
export function openImportBackupDialog(controller: AppController): void {
  const dialog = createDialog('modal--import');
  dialog.setAttribute('aria-labelledby', 'import-title');

  const area = h('textarea', {
    id: 'import-text',
    class: 'input textarea',
    rows: 5,
    placeholder: '기록 코드(MGK1:…) 또는 백업 JSON을 붙여넣으세요.',
    'aria-describedby': 'import-hint',
  });
  const errorEl = h('p', { id: 'import-error', class: 'field__error', 'aria-live': 'polite', hidden: true });
  const fileNote = h('p', { class: 'field__hint', 'aria-live': 'polite' });
  const fileInput = h('input', {
    id: 'import-file',
    type: 'file',
    accept: '.json,.txt,application/json,text/plain',
    class: 'sr-only',
  });
  const fileLabel = h(
    'label',
    { for: 'import-file', class: 'btn btn--outline btn--sm' },
    iconLabel('upload', '백업 파일 고르기'),
  );

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void file
      .text()
      .then((text) => {
        area.value = text;
        errorEl.hidden = true;
        fileNote.textContent = `${file.name} 파일을 읽었어요. [불러오기]를 눌러 주세요.`;
      })
      .catch(() => {
        errorEl.textContent = '파일을 읽지 못했어요.';
        errorEl.hidden = false;
      });
  });

  const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, '닫기');
  cancelBtn.addEventListener('click', () => dialog.close());
  const submitBtn = h(
    'button',
    { type: 'submit', class: 'btn btn--primary' },
    iconLabel('upload', '불러오기'),
  );

  const form = h(
    'form',
    { class: 'import-form', novalidate: true },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'import-text' }, '기록 코드 또는 백업 내용'),
      area,
      h(
        'p',
        { id: 'import-hint', class: 'field__hint' },
        '기록 코드는 [설정 → 기록 코드 만들기]에서 만들 수 있어요. 파일은 내보낸 .json 백업을 고르세요.',
      ),
      errorEl,
    ),
    h('div', { class: 'form-actions-inline' }, fileLabel, fileInput, fileNote),
    h('div', { class: 'modal__footer' }, cancelBtn, submitBtn),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = area.value.trim();
    if (!text) {
      errorEl.textContent = '불러올 기록 코드나 백업 내용을 넣어 주세요.';
      errorEl.hidden = false;
      area.focus();
      return;
    }
    void parseBackupText(text).then((data) => {
      if (!data) {
        errorEl.textContent = '불러올 수 없는 형식이에요. 기록 코드이거나 내보낸 백업 파일인지 확인해 주세요.';
        errorEl.hidden = false;
        return;
      }
      errorEl.hidden = true;
      openImportConfirm(controller, data, () => dialog.close());
    });
  });

  dialog.append(
    h(
      'div',
      { class: 'modal__header' },
      h('div', { class: 'modal__eyebrow' }, icon('upload'), h('span', {}, '기록 불러오기')),
      h('h2', { id: 'import-title' }, '다른 기기의 기록 가져오기'),
      h(
        'p',
        { class: 'modal__subtitle' },
        '기록 코드를 붙여넣거나 백업 파일을 고르면 프로필·기록·설정을 다시 불러와요. 같은 기기의 기록은 덮어써요.',
      ),
    ),
    h('div', { class: 'modal__body modal__body--flush' }, form),
  );
  mountDialog(dialog);
  area.focus();
}

/** 개인정보를 뺀 진단 문자열을 클립보드에 복사한다. */
export function copyDiagnostics(controller: AppController): void {
  const report = buildDiagnosticReport(controller.store.getState());
  void copyText(report).then((ok) => {
    controller.showToast(
      ok
        ? '진단 정보를 복사했어요. 문제 신고 때 붙여넣어 주세요.'
        : '진단 정보를 복사하지 못했어요.',
    );
  });
}
