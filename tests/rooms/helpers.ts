import { expect, type Page } from '@playwright/test';

/** 시험용 관리자. playwright.room.config.ts의 VITE_TEST_ADMIN_EMAIL_SHA256과 짝이다. */
export const ADMIN_EMAIL = 'admin@example.com';

/** 보안 규칙이 확인하는 `/admins` 등록을 에뮬레이터에 넣는다. */
export async function seedAdmin(): Promise<void> {
  const response = await fetch('http://127.0.0.1:9000/admins.json?ns=demo-mogaksil-default-rtdb', {
    method: 'PUT',
    headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ [ADMIN_EMAIL.replaceAll('.', ',')]: true }),
  });
  expect(response.ok).toBe(true);
}

/**
 * Firebase Auth 에뮬레이터의 가짜 Google 로그인 창을 조작한다.
 * 계정 목록에 같은 이메일이 있으면 그 계정을 고르고, 없으면 새 계정을 만든다.
 */
export async function signInWithEmulatorGoogle(
  page: Page,
  email: string,
  displayName?: string,
): Promise<void> {
  // 에뮬레이터 로그인 창의 외부 스타일·글꼴은 테스트와 무관하므로 즉시 끊어 빠르게 진행한다
  await page
    .context()
    .route(/https:\/\/(unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, (route) =>
      route.abort(),
    );
  const popupPromise = page.waitForEvent('popup', { timeout: 15_000 });
  await page.getByRole('button', { name: /Google 계정으로 로그인/ }).click();
  const popup = await popupPromise;
  const closed = popup.waitForEvent('close', { timeout: 20_000 }).catch(() => undefined);
  await popup.waitForLoadState('domcontentloaded').catch(() => undefined);
  // 위젯의 인라인 스크립트가 실행되면 제공자 이름이 Google로 바뀐다
  await popup
    .waitForFunction(
      () => document.querySelector('.js-provider-id')?.textContent?.startsWith('Google') === true,
      null,
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  const existing = popup.locator('.js-reuse-account').filter({ hasText: email });
  if ((await existing.count()) > 0) {
    await existing.first().click();
  } else {
    await popup.locator('#add-account-button').click();
    await popup.locator('#email-input').fill(email);
    if (displayName) await popup.locator('#display-name-input').fill(displayName);
    await popup.locator('#sign-in').click();
  }
  await closed;
  await page.waitForTimeout(250);
}

export async function startOnboarding2d(page: Page, nickname: string): Promise<void> {
  await expect(page.locator('#nickname')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('닉네임').fill(nickname);
  await page.getByRole('button', { name: '2D로 시작' }).click();
  await expect(page.locator('.seat-grid')).toBeVisible({ timeout: 15_000 });
}

/** 메인 사이트에서 Google 로그인 게이트를 통과해 교사로 입장한다. */
export async function loginTeacher2d(
  page: Page,
  email: string,
  nickname: string,
  displayName?: string,
): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.gate')).toBeVisible({ timeout: 15_000 });
  await signInWithEmulatorGoogle(page, email, displayName);
  await startOnboarding2d(page, nickname);
}

/** 학생은 선생님이 공유한 방 링크(?room=CODE)로 입장한다. */
export async function enterGuest2d(page: Page, code: string, nickname: string): Promise<void> {
  await page.goto(`/?room=${code}`);
  await startOnboarding2d(page, nickname);
}

/** 관리자 페이지에 관리자 Google 계정으로 로그인한다. */
export async function loginAdmin(page: Page): Promise<void> {
  await page.goto('/admin.html');
  await expect(page.locator('#admin-app')).toBeVisible();
  if (await page.getByRole('button', { name: '관리자 Google 계정으로 로그인' }).count()) {
    await signInWithEmulatorGoogle(page, ADMIN_EMAIL, '관리자');
  }
  await expect(page.locator('#teachers-list')).toBeVisible({ timeout: 20_000 });
}

/** 교사 Host 화면에서 방을 닫는다 (2차 확인 포함). */
export async function closeRoomAsHost(page: Page): Promise<void> {
  await page.locator('.room-chip').click();
  const roomDialog = page.locator('dialog.modal--room');
  await expect(roomDialog).toBeVisible();
  await roomDialog.getByRole('button', { name: '교사 화면 열기' }).click();
  const host = page.locator('#host-dialog');
  await expect(host).toBeVisible();
  await host.getByRole('button', { name: '방 닫기' }).click();
  const confirm = page.locator('dialog.modal--confirm');
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '방 닫기' }).click();
  await expect(host).toBeHidden();
}
