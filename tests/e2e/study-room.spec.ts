import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const NICK = '초록고래';

async function enter2dSeated(page: Page, nickname = NICK): Promise<void> {
  await page.goto('/');
  await page.getByLabel('닉네임').fill(nickname);
  await page.getByRole('button', { name: '2D로 시작' }).click();
  await expect(page.locator('.seat-grid')).toBeVisible();
  await page.locator('.seat-card__sit').first().click();
  await expect(page.locator('.seat-card--me')).toContainText(nickname);
}

async function tabUntil(page: Page, text: string, max = 30): Promise<void> {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const found = await page.evaluate((needle) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      return (el.getAttribute('aria-label') ?? '').includes(needle) || (el.textContent ?? '').includes(needle);
    }, text);
    if (found) return;
  }
  throw new Error(`Tab으로 찾지 못함: ${text}`);
}

test.describe('모각실 — 정적 자습실 (Phase 1)', () => {
  test('온보딩에서 닉네임·색을 고르고 3D 교실에 앉는다', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('닉네임').fill(NICK);
    await page.locator('.swatch[title="초록"]').click();
    await page.locator('.swatch[title="민트색"]').click();
    await page.getByRole('button', { name: '3D로 시작' }).click();

    await expect(page.locator('canvas.scene-canvas')).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('.seat-tag--virtual')).toHaveCount(6);
    await expect(page.locator('.seat-banner')).toBeVisible();

    await page.getByRole('button', { name: '자동으로 앉기' }).click();
    await expect(page.locator('.seat-tag--me')).toContainText(NICK);
    await expect(page.locator('.seat-banner')).toBeHidden();
    await expect(page.locator('.hud__primary')).toBeEnabled();
    await expect(page.locator('.hud__primary')).toContainText('집중 시작 · 25분');

    const profile = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:profile') ?? 'null') as Record<string, unknown> | null,
    );
    expect(profile?.avatarColor).toBe('#22c55e');
    expect(profile?.lampColor).toBe('#6ee7b7');
    expect(String(profile?.seatId)).toMatch(/^r[0-3]c[0-5]$/);
  });

  test('가짜 시계로 25분을 보내면 완료 카드·세션 기록·화분 1단계가 되고 새로고침 후에도 유지된다', async ({
    page,
  }) => {
    await page.clock.install();
    await enter2dSeated(page);

    await page.getByRole('button', { name: /집중 시작 · 25분/ }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');

    await page.clock.fastForward(25 * 60 * 1000);

    const dialog = page.locator('dialog.modal--completion');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading')).toHaveText('25분 집중 완료!');

    await dialog.getByRole('button', { name: '바로 기록 보기' }).click();
    const stats = page.locator('dialog.modal--stats');
    await expect(stats).toBeVisible();
    await expect(stats.locator('.stat-card--hero')).toContainText('25분');
    await expect(stats.locator('.stat-card--hero')).toContainText('1블록');
    await expect(stats.locator('.session-item')).toHaveCount(1);
    await expect(stats.locator('.session-item')).toContainText('25분 완료');
    await stats.getByRole('button', { name: '교실로' }).click();

    await expect(page.locator('.hud__meta')).toContainText('화분 1단계');
    await expect(page.locator('.today-chip')).toHaveText('오늘 25분 · 1블록');

    const stored = await page.evaluate(() => ({
      sessions: JSON.parse(localStorage.getItem('mogaksil:v1:sessions') ?? '[]') as Array<
        Record<string, unknown>
      >,
      garden: JSON.parse(localStorage.getItem('mogaksil:v1:garden') ?? 'null') as Record<
        string,
        unknown
      > | null,
    }));
    expect(stored.sessions).toHaveLength(1);
    expect(stored.sessions[0]).toMatchObject({ completed: true, focusMin: 25, plannedMin: 25 });
    expect(stored.garden).toEqual({ totalFocusMin: 25, blocksCompleted: 1 });

    await page.reload();
    await expect(page.locator('.seat-grid')).toBeVisible();
    await expect(page.locator('.today-chip')).toHaveText('오늘 25분 · 1블록');
    await expect(page.locator('.hud__meta')).toContainText('화분 1단계');
  });

  test('수동 종료는 절반 이상이면 기록하고 절반 미만이면 기록하지 않는다', async ({ page }) => {
    await page.clock.install();
    await enter2dSeated(page);
    await page.getByRole('button', { name: /집중 시작 · 25분/ }).click();

    // 13분(52%) → 기록 대상
    await page.clock.fastForward(13 * 60 * 1000);
    await page.getByRole('button', { name: '여기까지' }).click();
    const dialog = page.locator('dialog.modal--confirm');
    await expect(dialog).toContainText('기록하고 마치기');
    await dialog.getByRole('button', { name: '기록하고 마치기' }).click();

    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('.today-chip')).toHaveText('오늘 13분 · 0블록');
    const sessions = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:sessions') ?? '[]') as Array<Record<string, unknown>>,
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ completed: false, focusMin: 13 });
    await expect(page.locator('.hud__meta')).toContainText('화분 0단계');

    // 다시 5분(20%) → 기록 없음
    await page.getByRole('button', { name: /집중 시작 · 25분/ }).click();
    await page.clock.fastForward(5 * 60 * 1000);
    await page.getByRole('button', { name: '여기까지' }).click();
    const dialog2 = page.locator('dialog.modal--confirm');
    await expect(dialog2).toContainText('기록되지 않아요');
    await dialog2.getByRole('button', { name: '그만하기' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'idle');
    const after = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:sessions') ?? '[]') as Array<Record<string, unknown>>,
    );
    expect(after).toHaveLength(1);
    await expect(page.locator('.today-chip')).toHaveText('오늘 13분 · 0블록');
  });

  test('2D 보기에서 타이머 시작·일시정지·계속이 되고 새로고침 후에도 이어진다', async ({ page }) => {
    await enter2dSeated(page);
    await page.getByRole('button', { name: /집중 시작 · 25분/ }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');
    await expect.poll(async () => page.title()).toMatch(/^\(\d{2}:\d{2}\) 모각실$/);

    await page.getByRole('button', { name: '일시정지' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'paused');
    await expect(page.locator('.seat-card--me')).toContainText('일시정지');
    const paused = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:active') ?? 'null') as Record<string, unknown> | null,
    );
    expect(paused?.state).toBe('paused');

    await page.getByRole('button', { name: '계속하기' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');

    await page.reload();
    await expect(page.locator('.seat-card--me')).toContainText('집중 중');
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');
    await expect(page.locator('.seat-card--me')).toContainText(NICK);
  });

  test('WebGL이 없으면 2D로 자동 시작하고 3D 버튼이 비활성화된다', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function patched(
        this: HTMLCanvasElement,
        type: string,
        ...args: unknown[]
      ) {
        if (typeof type === 'string' && type.toLowerCase().includes('webgl')) return null;
        return (original as (...a: unknown[]) => unknown).call(this, type, ...args);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto('/');

    await expect(page.getByRole('button', { name: '3D 보기를 쓸 수 없어요' })).toBeDisabled();
    await page.getByLabel('닉네임').fill(NICK);
    const start2d = page.getByRole('button', { name: '2D로 시작' });
    await expect(start2d).toBeEnabled();
    await start2d.click();

    await expect(page.locator('.seat-grid')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '3D로 보기' })).toBeDisabled();

    await page.locator('.seat-card__sit').first().click();
    await expect(page.locator('.hud__primary')).toBeEnabled();
  });

  test('서비스 워커가 준비되면 오프라인에서도 다시 열리고 타이머가 동작한다', async ({ page, context }) => {
    await enter2dSeated(page);
    await page.getByRole('button', { name: /집중 시작 · 25분/ }).click();
    await page.getByRole('button', { name: '일시정지' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'paused');

    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 })
      .toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.seat-grid')).toBeVisible();
    await expect(page.locator('.seat-card--me')).toContainText(NICK);
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'paused');

    await page.getByRole('button', { name: '계속하기' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');
    await context.setOffline(false);
  });

  test('키보드 Tab/Enter만으로 온보딩 → 타이머 시작 → 일시정지가 된다', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.locator('#nickname')).toBeFocused();
    await page.keyboard.type('키보드학생');

    await tabUntil(page, '3D로 시작');
    await page.keyboard.press('Enter');
    await expect(page.locator('canvas.scene-canvas')).toBeVisible({ timeout: 25_000 });

    await tabUntil(page, '자동으로 앉기');
    await page.keyboard.press('Enter');
    await tabUntil(page, '집중 시작');
    await page.keyboard.press('Enter');
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: '일시정지' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'paused');
  });

  test('기록·성장 모달에서 오늘 요약과 최근 7일 그래프를 본다', async ({ page }) => {
    await enter2dSeated(page);
    await page.getByRole('button', { name: '기록 보기', exact: true }).click();
    const stats = page.locator('dialog.modal--stats');
    await expect(stats).toBeVisible();
    await expect(stats.getByRole('heading', { level: 2 })).toHaveText('기록과 성장');
    await expect(stats.locator('.chart__col')).toHaveCount(7);
    await expect(stats.locator('.empty-note')).toContainText('아직 세션이 없어요');

    // Escape로 닫고 포커스가 원래 버튼으로 돌아온다
    await page.keyboard.press('Escape');
    await expect(stats).toBeHidden();
    await expect(page.getByRole('button', { name: '기록 보기', exact: true })).toBeFocused();
  });

  test('설정을 저장하면 타이머·모션 설정이 반영되고 데이터 초기화는 2차 확인을 거친다', async ({ page }) => {
    await enter2dSeated(page);
    await page.getByRole('button', { name: '설정 열기' }).click();
    const settings = page.locator('dialog.modal--settings');
    await expect(settings).toBeVisible();

    await settings.locator('#set-focus').fill('30');
    await settings.locator('#set-motion').check();
    await settings.getByRole('button', { name: '저장' }).click();
    await expect(settings).toBeHidden();
    await expect(page.locator('.hud__clock')).toHaveText('30:00');
    await expect(page.locator('.hud__primary')).toContainText('집중 시작 · 30분');
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    await page.getByRole('button', { name: '설정 열기' }).click();
    await page.getByRole('button', { name: '데이터 초기화' }).click();
    const confirm = page.locator('dialog.modal--confirm');
    await expect(confirm.getByRole('heading')).toHaveText('정말 모두 지울까요?');
    await confirm.getByRole('button', { name: '취소' }).click();
    await expect(confirm).toBeHidden();
    await expect(settings).toBeVisible();

    await page.getByRole('button', { name: '데이터 초기화' }).click();
    await confirm.getByRole('button', { name: '초기화' }).click();
    await expect(page.locator('.onboarding')).toBeVisible();
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mogaksil')));
    expect(keys).toEqual([]);
  });

  test('prefers-reduced-motion에서 펄스 애니메이션이 꺼진다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByLabel('닉네임').fill(NICK);
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
    const animation = await page
      .locator('.btn-pulse')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe('none');
  });

  test('접근성 자동 검사(axe)에서 온보딩·2D 교실·기록 모달에 위반이 없다', async ({ page }) => {
    await page.goto('/');
    const onboarding = await new AxeBuilder({ page }).analyze();
    expect(onboarding.violations).toEqual([]);

    await page.getByLabel('닉네임').fill(NICK);
    await page.getByRole('button', { name: '2D로 시작' }).click();
    await page.locator('.seat-card__sit').first().click();
    await expect(page.locator('.seat-card--me')).toContainText(NICK);
    const classroom = await new AxeBuilder({ page }).analyze();
    expect(classroom.violations).toEqual([]);

    await page.getByRole('button', { name: '기록 보기', exact: true }).click();
    await expect(page.locator('dialog.modal--stats')).toBeVisible();
    const stats = await new AxeBuilder({ page }).analyze();
    expect(stats.violations).toEqual([]);
  });
});
