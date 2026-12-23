import type { AppController } from '../app/controller';
import { validateNickname } from '../domain/nickname';
import { AVATAR_COLORS, LAMP_COLORS, type ViewMode } from '../domain/types';
import { h, icon, iconLabel } from './dom';
import { openUpdateLogDialog } from './update-log';

const AVATAR_NAMES = ['파랑', '초록', '주황', '분홍', '보라', '청록', '노랑', '빨강'];
const LAMP_NAMES = ['호박색', '따뜻한 흰색', '산호색', '민트색'];

function swatchGroup(
  name: string,
  legend: string,
  colors: readonly string[],
  names: readonly string[],
): { fieldset: HTMLFieldSetElement; getValue: () => string } {
  const fieldset = h('fieldset', { class: 'swatches' });
  fieldset.append(h('legend', {}, legend));
  const options = h('div', { class: 'swatches__row' });
  colors.forEach((color, index) => {
    const input = h('input', {
      type: 'radio',
      name,
      value: color,
      class: 'sr-only swatch__input',
      checked: index === 0,
    });
    const label = h(
      'label',
      { class: 'swatch', title: names[index] },
      input,
      h('span', { class: 'swatch__dot', 'data-color': color }),
      h('span', { class: 'sr-only' }, names[index]),
    );
    options.append(label);
  });
  fieldset.append(options);
  return {
    fieldset,
    getValue: () => {
      const checked = fieldset.querySelector<HTMLInputElement>('input[name="' + name + '"]:checked');
      return checked?.value ?? colors[0] ?? '';
    },
  };
}

export function mountOnboarding(root: HTMLElement, controller: AppController): () => void {
  const state = controller.store.getState();

  const nicknameInput = h('input', {
    id: 'nickname',
    name: 'nickname',
    class: 'input',
    type: 'text',
    maxlength: 20,
    placeholder: '예: 초록고래',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-describedby': 'nickname-hint nickname-error',
    required: true,
  });
  const errorEl = h('p', { id: 'nickname-error', class: 'field__error', 'aria-live': 'polite' });
  const hintEl = h(
    'p',
    { id: 'nickname-hint', class: 'field__hint' },
    '2~10자 · 실명·학교명은 넣지 않아요',
  );

  const avatar = swatchGroup('avatarColor', '아바타 색', AVATAR_COLORS, AVATAR_NAMES);
  const lamp = swatchGroup('lampColor', '램프 색', LAMP_COLORS, LAMP_NAMES);

  // 미리보기 SVG (외부 입력 없이 색상만 반영)
  const previewBody = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  previewBody.setAttribute('x', '32');
  previewBody.setAttribute('y', '62');
  previewBody.setAttribute('width', '56');
  previewBody.setAttribute('height', '42');
  previewBody.setAttribute('rx', '22');
  previewBody.setAttribute('fill', AVATAR_COLORS[0]);
  const previewLamp = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  previewLamp.setAttribute('cx', '60');
  previewLamp.setAttribute('cy', '22');
  previewLamp.setAttribute('r', '8');
  previewLamp.setAttribute('fill', LAMP_COLORS[0]);
  const preview = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  preview.setAttribute('viewBox', '0 0 120 120');
  preview.setAttribute('class', 'avatar-preview');
  preview.setAttribute('role', 'img');
  preview.setAttribute('aria-label', '아바타 미리보기');
  const previewBg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  previewBg.setAttribute('cx', '60');
  previewBg.setAttribute('cy', '60');
  previewBg.setAttribute('r', '56');
  previewBg.setAttribute('fill', '#D4B895');
  const previewHead = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  previewHead.setAttribute('cx', '60');
  previewHead.setAttribute('cy', '46');
  previewHead.setAttribute('r', '20');
  previewHead.setAttribute('fill', '#F1DFC4');
  preview.append(previewBg, previewBody, previewHead, previewLamp);

  const syncPreview = () => {
    previewBody.setAttribute('fill', avatar.getValue());
    previewLamp.setAttribute('fill', lamp.getValue());
  };
  avatar.fieldset.addEventListener('change', syncPreview);
  lamp.fieldset.addEventListener('change', syncPreview);

  const webglUnsupported = state.webglIssue === 'unsupported';

  const start3d = h(
    'button',
    {
      type: 'submit',
      class: `btn btn--primary btn--lg ${webglUnsupported ? '' : 'btn-pulse'}`,
      disabled: true,
    },
    webglUnsupported ? '3D 보기를 쓸 수 없어요' : iconLabel('cube', '3D로 시작'),
  );
  const start2d = h(
    'button',
    {
      type: 'button',
      class: `btn btn--lg btn--outline ${webglUnsupported ? 'btn-pulse' : ''}`,
      disabled: true,
    },
    iconLabel('grid', '2D로 시작'),
  );

  const form = h(
    'form',
    { class: 'onboarding__form', novalidate: true },
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'nickname', class: 'field__label' }, '닉네임'),
      nicknameInput,
      hintEl,
      errorEl,
    ),
    h(
      'div',
      { class: 'onboarding__colors' },
      avatar.fieldset,
      lamp.fieldset,
      h('div', { class: 'onboarding__preview' }, preview),
    ),
    h(
      'div',
      { class: 'onboarding__actions' },
      start3d,
      start2d,
    ),
    h(
      'p',
      { class: 'fineprint' },
      '계정도 이메일도 필요 없어요. 기록은 이 기기 안에만 저장돼요.',
    ),
  );

  const refresh = (showErrors: boolean) => {
    const result = validateNickname(nicknameInput.value);
    const hasInput = result.value.length > 0;
    const shouldShow = !result.ok && (showErrors || hasInput);
    errorEl.textContent = shouldShow && !result.ok ? result.reason : '';
    errorEl.hidden = errorEl.textContent === '';
    nicknameInput.setAttribute('aria-invalid', String(shouldShow));
    nicknameInput.classList.toggle('input--invalid', shouldShow);
    start3d.disabled = !result.ok || webglUnsupported;
    start2d.disabled = !result.ok;
  };

  const submit = (mode: ViewMode) => {
    const result = validateNickname(nicknameInput.value);
    if (!result.ok) {
      refresh(true);
      nicknameInput.focus();
      return;
    }
    const outcome = controller.createProfile({
      nickname: result.value,
      avatarColor: avatar.getValue(),
      lampColor: lamp.getValue(),
      viewMode: mode,
    });
    if (!outcome.ok) {
      errorEl.textContent = outcome.reason;
      errorEl.hidden = false;
      nicknameInput.focus();
    }
  };

  nicknameInput.addEventListener('input', () => refresh(false));
  nicknameInput.addEventListener('blur', () => refresh(true));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit('3d');
  });
  start2d.addEventListener('click', () => submit('2d'));

  const updatesBtn = h(
    'button',
    { type: 'button', class: 'btn btn--ghost btn--sm' },
    iconLabel('history', '업데이트 내역'),
  );
  updatesBtn.addEventListener('click', () => openUpdateLogDialog());

  const view = h(
    'main',
    { class: 'onboarding', id: 'main-content' },
    h(
      'section',
      { class: 'onboarding__card', 'aria-labelledby': 'onboarding-title' },
      h(
        'div',
        { class: 'onboarding__brand' },
        h('div', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('sprout')),
        h('p', { class: 'eyebrow' }, '3D 우리 반 자습실'),
        h('h1', { id: 'onboarding-title' }, '모각실'),
        h(
          'p',
          { class: 'lede' },
          '같이 있는데 조용한 자습실. 25분 집중하고, 내 책상 위 화분을 키워 보세요.',
        ),
      ),
      form,
      h(
        'div',
        { class: 'onboarding__notes' },
        h(
          'p',
          { class: 'note-chip' },
          icon('target'),
          h('span', {}, '자유 채팅 없이 상태와 타이머만 조용히 나눠요'),
        ),
        h(
          'p',
          { class: 'note-chip' },
          icon('sound'),
          h('span', {}, '소리는 기본 꺼짐 · 언제든 직접 켤 수 있어요'),
        ),
      ),
    ),
    h('footer', { class: 'onboarding__footer' }, updatesBtn),
  );

  root.replaceChildren(view);
  refresh(false);

  return () => {
    root.replaceChildren();
  };
}
