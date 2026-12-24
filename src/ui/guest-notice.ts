import { h, icon, iconLabel } from './dom';

function baseHref(): string {
  return import.meta.env.BASE_URL || '/';
}

function shell(titleId: string, body: HTMLElement): HTMLElement {
  return h(
    'main',
    { class: 'gate', id: 'main-content' },
    h(
      'section',
      { class: 'onboarding__card gate__card', 'aria-labelledby': titleId },
      h(
        'div',
        { class: 'onboarding__brand gate__brand' },
        h('div', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('sprout')),
        h('p', { class: 'eyebrow' }, '학생 참여 모드'),
        h('h1', {}, '모각실'),
      ),
      body,
    ),
  );
}

/** 방 링크를 확인하는 동안 잠깐 보여 주는 화면 (자습실 기능은 열지 않는다). */
export function mountGuestChecking(root: HTMLElement): void {
  document.documentElement.dataset.screen = 'gate';
  root.replaceChildren(
    shell(
      'guest-checking-title',
      h(
        'div',
        { class: 'gate__body' },
        h('h2', { id: 'guest-checking-title', class: 'gate__heading' }, '방에 연결하는 중이에요'),
        h(
          'p',
          { class: 'gate__status', role: 'status', 'aria-live': 'polite' },
          '선생님이 연 방을 확인하고 있어요…',
        ),
      ),
    ),
  );
}

/** 방 링크로 들어올 수 없을 때 보여 주는 안내 화면. */
export function mountGuestError(
  root: HTMLElement,
  options: { title: string; message: string; canRetry?: boolean },
): void {
  document.documentElement.dataset.screen = 'gate';
  const actions = h('div', { class: 'gate__actions' });
  if (options.canRetry) {
    const retryBtn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn--lg btn-pulse' },
      iconLabel('reset', '다시 시도'),
    );
    retryBtn.addEventListener('click', () => window.location.reload());
    actions.append(retryBtn);
  }
  actions.append(
    h(
      'a',
      { class: 'btn btn--ghost btn--lg', href: baseHref() },
      '교사 로그인으로 가기',
    ),
  );
  root.replaceChildren(
    shell(
      'guest-error-title',
      h(
        'div',
        { class: 'gate__body' },
        h('h2', { id: 'guest-error-title', class: 'gate__heading' }, options.title),
        h('p', { class: 'gate__text' }, options.message),
        actions,
        h(
          'p',
          { class: 'gate__text gate__text--small' },
          '학생은 선생님이 공유한 방 링크로만 참여할 수 있어요.',
        ),
      ),
    ),
  );
}
