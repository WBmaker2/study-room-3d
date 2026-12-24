import type { AppController } from '../app/controller';
import { validateNickname } from '../domain/nickname';
import {
  ACCESSORY_LABELS,
  AVATAR_COLORS,
  LAMP_COLORS,
  type AccessoryId,
  type ViewMode,
} from '../domain/types';
import { h, icon, iconLabel } from './dom';
import { canInstall, onInstallChange, promptInstall, setupInstallPrompt } from './install';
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

function accessoryGroup(): { fieldset: HTMLFieldSetElement; getValue: () => AccessoryId } {
  const fieldset = h('fieldset', { class: 'swatches' });
  fieldset.append(h('legend', {}, '아바타 꾸미기'));
  const options = h('div', { class: 'picks', role: 'radiogroup', 'aria-label': '아바타 꾸미기' });
  ACCESSORY_LABELS.forEach((label, index) => {
    const input = h('input', {
      type: 'radio',
      name: 'accessory',
      value: String(index),
      class: 'sr-only pick__input',
      checked: index === 0,
    });
    options.append(
      h(
        'label',
        { class: 'pick' },
        input,
        h('span', { class: 'pick__box' }, label),
      ),
    );
  });
  fieldset.append(options);
  return {
    fieldset,
    getValue: () => {
      const checked = fieldset.querySelector<HTMLInputElement>('input[name="accessory"]:checked');
      const n = Number(checked?.value ?? 0);
      return n === 1 || n === 2 ? n : 0;
    },
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export function mountOnboarding(root: HTMLElement, controller: AppController): () => void {
  const state = controller.store.getState();
  setupInstallPrompt();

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
  const accessory = accessoryGroup();

  // 미리보기 SVG (외부 입력 없이 색상·꾸미기만 반영)
  const previewBody = svgEl('rect', {
    x: '32',
    y: '62',
    width: '56',
    height: '42',
    rx: '22',
    fill: AVATAR_COLORS[0],
  });
  const previewLamp = svgEl('circle', { cx: '60', cy: '20', r: '7', fill: LAMP_COLORS[0] });
  const previewHead = svgEl('circle', { cx: '60', cy: '46', r: '20', fill: '#F1DFC4' });
  const previewBun = svgEl('circle', { cx: '60', cy: '23', r: '7', fill: '#4a3a2c' });
  previewBun.style.display = 'none';
  const previewCupL = svgEl('circle', { cx: '39', cy: '47', r: '5.5', fill: '#35373d' });
  const previewCupR = svgEl('circle', { cx: '81', cy: '47', r: '5.5', fill: '#35373d' });
  const previewBand = svgEl('path', {
    d: 'M39 47 A21 21 0 0 1 81 47',
    fill: 'none',
    stroke: '#35373d',
    'stroke-width': '4',
    'stroke-linecap': 'round',
  });
  previewCupL.style.display = 'none';
  previewCupR.style.display = 'none';
  previewBand.style.display = 'none';

  const preview = svgEl('svg', {
    viewBox: '0 0 120 120',
    class: 'avatar-preview',
    role: 'img',
    'aria-label': '아바타 미리보기',
  });
  preview.append(
    svgEl('circle', { cx: '60', cy: '60', r: '56', fill: '#D4B895' }),
    previewBody,
    previewHead,
    previewLamp,
    previewBun,
    previewBand,
    previewCupL,
    previewCupR,
  );

  const syncPreview = () => {
    previewBody.setAttribute('fill', avatar.getValue());
    previewLamp.setAttribute('fill', lamp.getValue());
    const acc = accessory.getValue();
    previewBun.style.display = acc === 1 ? '' : 'none';
    previewBand.style.display = acc === 2 ? '' : 'none';
    previewCupL.style.display = acc === 2 ? '' : 'none';
    previewCupR.style.display = acc === 2 ? '' : 'none';
  };
  avatar.fieldset.addEventListener('change', syncPreview);
  lamp.fieldset.addEventListener('change', syncPreview);
  accessory.fieldset.addEventListener('change', syncPreview);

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

  const accessMode = state.access.mode;
  const fineprint =
    accessMode === 'teacher'
      ? 'Google 계정은 승인된 교사 확인에만 쓰고, 공부 기록은 이 기기 안에만 저장돼요.'
      : accessMode === 'guest'
        ? '방 코드 링크로 참여한 학생 모드예요. 공부 기록은 이 기기 안에만 저장돼요.'
        : '계정도 이메일도 필요 없어요. 기록은 이 기기 안에만 저장돼요.';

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
    h('div', { class: 'onboarding__accessory' }, accessory.fieldset),
    h(
      'div',
      { class: 'onboarding__actions' },
      start3d,
      start2d,
    ),
    h('p', { class: 'fineprint' }, fineprint),
    h(
      'p',
      { class: 'fineprint fineprint--soft' },
      '자리는 자동으로 정해지고, 교실에서 [자리 바꾸기]로 언제든 옮길 수 있어요.',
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
      accessory: accessory.getValue(),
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

  const installBtn = h(
    'button',
    { type: 'button', class: 'btn btn--outline btn--sm' },
    iconLabel('download', '앱으로 설치'),
  );
  installBtn.hidden = !canInstall();
  installBtn.addEventListener('click', () => {
    void promptInstall().then((result) => {
      if (result === 'unavailable') {
        controller.showToast('지금은 설치 안내를 띄울 수 없어요. 브라우저 메뉴의 [홈 화면에 추가]를 이용해 주세요.');
      } else if (result === 'accepted') {
        controller.showToast('홈 화면에 모각실을 설치했어요.');
      }
    });
  });
  const unsubscribeInstall = onInstallChange(() => {
    installBtn.hidden = !canInstall();
  });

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
        h(
          'p',
          { class: 'eyebrow' },
          accessMode === 'guest'
            ? '학생 참여 모드'
            : accessMode === 'teacher'
              ? '교사 전용 자습실'
              : '3D 우리 반 자습실',
        ),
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
    h('div', { class: 'onboarding__footer' }, installBtn, updatesBtn),
  );

  root.replaceChildren(view);
  refresh(false);
  syncPreview();

  return () => {
    unsubscribeInstall();
    root.replaceChildren();
  };
}
