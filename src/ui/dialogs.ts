export function createDialog(className = ''): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = `modal ${className}`.trim();
  return dialog;
}

/** #dialog-root에 붙이고 모달로 연다. 닫히면 DOM에서 제거된다. */
export function mountDialog(dialog: HTMLDialogElement): void {
  const root = document.getElementById('dialog-root') ?? document.body;
  root.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  if (!dialog.open) dialog.showModal();
}

export function closeDialog(dialog: HTMLDialogElement): void {
  if (dialog.open) dialog.close();
  else dialog.remove();
}

export function dialogHeader(title: string, subtitle?: string): HTMLElement {
  const id = `dlg-title-${Math.random().toString(36).slice(2, 8)}`;
  const header = document.createElement('div');
  header.className = 'modal__header';
  const h2 = document.createElement('h2');
  h2.id = id;
  h2.textContent = title;
  header.append(h2);
  if (subtitle) {
    const p = document.createElement('p');
    p.className = 'modal__subtitle';
    p.textContent = subtitle;
    header.append(p);
  }
  header.dataset.titleId = id;
  return header;
}
