import type { AppController } from '../app/controller';
import { h, icon } from './dom';

/** 전역 토스트 한 개를 표시한다. 새 토스트가 오면 이전 것을 바꾼다. */
export function mountToasts(container: HTMLElement, controller: AppController): () => void {
  let timer = 0;

  const hide = () => {
    window.clearTimeout(timer);
    container.replaceChildren();
  };

  const render = () => {
    const toast = controller.store.getState().toast;
    window.clearTimeout(timer);
    if (!toast) {
      container.replaceChildren();
      return;
    }

    const closeBtn = h(
      'button',
      { type: 'button', class: 'toast__close', 'aria-label': '알림 닫기' },
      icon('close'),
    );
    const node = h(
      'div',
      { class: 'toast', role: 'status' },
      h('p', { class: 'toast__message' }, toast.message),
    );

    if (toast.actionLabel && toast.onAction) {
      const action = toast.actionLabel;
      const onAction = toast.onAction;
      const actionBtn = h('button', { type: 'button', class: 'btn btn--primary btn--sm' }, action);
      actionBtn.addEventListener('click', () => {
        onAction();
        controller.dismissToast(toast.id);
      });
      node.append(actionBtn);
    }
    node.append(closeBtn);
    closeBtn.addEventListener('click', () => controller.dismissToast(toast.id));

    container.replaceChildren(node);
    timer = window.setTimeout(
      () => {
        controller.dismissToast(toast.id);
      },
      toast.actionLabel ? 9000 : 5500,
    );
  };

  const unsubscribe = controller.store.subscribe((state, prev) => {
    if (state.toast !== prev.toast) render();
  });
  render();

  return () => {
    unsubscribe();
    hide();
  };
}
