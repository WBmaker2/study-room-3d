import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const NICK = '초록고래';
const BASE_SETTINGS = {
  focusMin: 25,
  breakMin: 5,
  longBreakMin: 10,
  soundId: 'none',
  volume: 0.6,
  reducedMotion: false,
  weeklyGoalBlocks: 10,
  theme: 'light',
  highContrast: false,
  fontScale: 'normal',
  roomTheme: 'classic',
  notifications: false,
  keepAwake: false,
};

async function enter2d(page: Page, nickname = NICK): Promise<void> {
  await page.goto('/');
  await page.getByLabel('닉네임').fill(nickname);
  await page.getByRole('button', { name: '2D로 시작' }).click();
  await expect(page.locator('.seat-grid')).toBeVisible();
  await expect(page.locator('.seat-card--me')).toContainText(nickname);
}

async function seedStorage(
  page: Page,
  data: Record<string, unknown>,
): Promise<void> {
  await page.addInitScript((entries) => {
    try {
      for (const [key, value] of entries) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch {
      // ignore
    }
  }, Object.entries(data));
}

function session(date: string, suffix: string, focusMin = 25) {
  const [y, m, d] = date.split('-').map(Number);
  const startedAt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 19, 0).getTime();
  return {
    id: `s_${date}_${suffix}`,
    date,
    startedAt,
    endedAt: startedAt + focusMin * 60_000,
    plannedMin: 25,
    focusMin,
    completed: true as const,
    mode: 'focus' as const,
  };
}

const fixtureProfile = {
  nickname: NICK,
  avatarColor: '#3b82f6',
  lampColor: '#fbbf24',
  accessory: 0,
  seatId: 'r0c0',
  viewMode: '2d',
};

test.describe('모각실 v2 — 자동 좌석·목표·자리', () => {
  test('온보딩 뒤 바로 앉아 있고, 자리 바꾸기로 빈 자리로 옮긴다', async ({ page }) => {
    await enter2d(page);
    const before = await page.locator('.seat-card--me').getAttribute('data-seat');
    expect(before).toMatch(/^r[0-3]c[0-5]$/);

    await page.getByRole('button', { name: '자리 바꾸기' }).click();
    const dialog = page.locator('dialog.modal--seat');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.seat-pick')).toHaveCount(24);
    await expect(dialog.locator('.seat-pick--taken')).toHaveCount(7); // 연습 친구 6 + 나

    const free = dialog.locator('.seat-pick:not([disabled])').first();
    const label = await free.locator('.seat-pick__seat').textContent();
    await free.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.seat-card--me')).not.toHaveAttribute('data-seat', before ?? '');
    await expect(page.locator('.seat-card--me .seat-card__seat')).toHaveText(label ?? '');

    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:profile') ?? 'null') as Record<string, unknown>,
    );
    expect(stored.seatId).not.toBe(before);
  });

  test('오늘의 목표를 적으면 2D 머리말·발표 모드에 보이고 새로고침 후에도 유지된다', async ({ page }) => {
    await enter2d(page);
    await page.locator('.hud__goal-chip').click();
    const goalDialog = page.locator('dialog.modal--goal');
    await expect(goalDialog).toBeVisible();
    await page.locator('#goal-input').fill('수학 오답 노트 2장 끝내기');
    await page.getByRole('button', { name: '칠판에 쓰기' }).click();
    await expect(goalDialog).toBeHidden();

    await expect(page.locator('.grid-view__goal')).toContainText('수학 오답 노트 2장 끝내기');
    await expect(page.locator('.hud__goal-chip')).toContainText('목표: 수학 오답 노트 2장 끝내기');
    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:goal') ?? 'null') as Record<string, unknown> | null,
    );
    expect(stored?.text).toBe('수학 오답 노트 2장 끝내기');

    await page.reload();
    await expect(page.locator('.grid-view__goal')).toContainText('수학 오답 노트 2장 끝내기');

    await page.getByRole('button', { name: '발표 모드 열기' }).click();
    const projector = page.locator('dialog.modal--projector');
    await expect(projector).toBeVisible();
    await expect(projector.locator('.projector__goal')).toContainText('수학 오답 노트 2장 끝내기');
    await expect(projector.locator('.projector__clock')).toHaveText('25:00');
    await expect(projector.locator('.projector__stat')).toHaveCount(4);
    await projector.getByRole('button', { name: '닫기' }).click();
    await expect(projector).toBeHidden();

    await page.locator('.hud__goal-chip').click();
    await page.getByRole('button', { name: '목표 지우기' }).click();
    await expect(page.locator('.grid-view__goal')).toContainText('목표를 적어');
    const cleared = await page.evaluate(() => localStorage.getItem('mogaksil:v1:goal'));
    expect(cleared).toBeNull();
  });
});

test.describe('모각실 v2 — 단축키·팔레트·휴식 가이드', () => {
  test('Ctrl+K 명령 팔레트로 목표를 열고, Space로 시작·일시정지를 오간다', async ({ page }) => {
    await enter2d(page);
    await page.keyboard.press('Control+k');
    const palette = page.locator('#command-palette');
    await expect(palette).toBeVisible();
    const input = palette.locator('#palette-input');
    await expect(input).toBeFocused();
    await input.fill('목표');
    await expect(palette.locator('.palette__item')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('dialog.modal--goal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.modal--goal')).toBeHidden();

    await page.locator('.grid-view__head h2').click();
    await page.keyboard.press('Space');
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');
    await page.keyboard.press('Space');
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'paused');
    await page.keyboard.press('Space');
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'focusing');
  });

  test('25분 완료 카드와 휴식 안내에 휴식 가이드가 보이고, 휴식이 끝나면 알린다', async ({ page }) => {
    await page.clock.install();
    await enter2d(page);
    await page.getByRole('button', { name: /집중 시작 · 25분/ }).click();
    await page.clock.fastForward(25 * 60 * 1000);

    const completion = page.locator('dialog.modal--completion');
    await expect(completion).toBeVisible();
    await expect(completion.locator('.modal__guide')).toContainText(/눈을|어깨를|물 한 잔|자리에서|책상 위/);
    await completion.getByRole('button', { name: '휴식 시작' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'break');
    await expect(page.locator('.hud__session-info')).toContainText(/눈을|어깨를|물 한 잔|자리에서|책상 위/);

    await page.getByRole('button', { name: '휴식 일시정지' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'breakPaused');
    await page.getByRole('button', { name: '휴식 계속하기' }).click();
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'break');

    await page.clock.fastForward(5 * 60 * 1000);
    await expect(page.locator('.hud')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('.toast')).toContainText('휴식이 끝났어요');
  });
});

test.describe('모각실 v2 — 주간 목표·히트맵·리포트', () => {
  test('주간 목표 달성과 4주 히트맵을 보여 주고 주간·월간 리포트 PNG를 내려받는다', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 23, 20, 0, 0) });
    await seedStorage(page, {
      'mogaksil:v1:profile': fixtureProfile,
      'mogaksil:v1:settings': { ...BASE_SETTINGS, weeklyGoalBlocks: 3 },
      'mogaksil:v1:sessions': [
        session('2026-12-21', 'a'),
        session('2026-12-22', 'b'),
        session('2026-12-23', 'c'),
      ],
      'mogaksil:v1:garden': { totalFocusMin: 75, blocksCompleted: 3 },
    });
    await page.goto('/');
    await expect(page.locator('.seat-grid')).toBeVisible();

    await page.getByRole('button', { name: '기록 보기', exact: true }).click();
    const stats = page.locator('dialog.modal--stats');
    await expect(stats).toBeVisible();
    await expect(stats.locator('.goal-card__count')).toContainText('3 / 3블록');
    await expect(stats.locator('.weekly-badge')).toHaveText('이번 주 목표 달성!');
    await expect(stats.locator('.heat-cell')).toHaveCount(28);
    await expect(stats.locator('.heat-cell--today')).toHaveText('23');
    await expect(stats.locator('.stat-card--hero')).toContainText('25분');
    await expect(stats.locator('.stat-card--hero')).toContainText('1블록 완료');

    const weekDownload = page.waitForEvent('download');
    await stats.getByRole('button', { name: '주간 리포트 PNG' }).click();
    const weekFile = await weekDownload;
    expect(weekFile.suggestedFilename()).toBe('mogaksil-week-2026-12-21.png');
    await expect(stats.locator('.report-status')).toContainText('주간 리포트를 저장했어요');

    const monthDownload = page.waitForEvent('download');
    await stats.getByRole('button', { name: '월간 리포트 PNG' }).click();
    const monthFile = await monthDownload;
    expect(monthFile.suggestedFilename()).toBe('mogaksil-report-2026-12.png');
  });
});

test.describe('모각실 v2 — 백업·기록 코드', () => {
  test('백업 파일·기록 코드를 만들고, 붙여넣어 다른 프로필로 복원한다', async ({ page }) => {
    await enter2d(page);
    await page.getByRole('button', { name: '설정 열기' }).click();
    const settings = page.locator('dialog.modal--settings');
    await expect(settings).toBeVisible();

    // 1) 백업 파일 내려받기
    const downloadPromise = page.waitForEvent('download');
    await settings.getByRole('button', { name: '백업 파일 내보내기' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^mogaksil-backup-\d{8}\.json$/);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const { readFile } = await import('node:fs/promises');
    const backupText = await readFile(filePath as string, 'utf8');
    const parsed = JSON.parse(backupText) as { app: string; profile: { nickname: string } };
    expect(parsed.app).toBe('mogaksil');
    expect(parsed.profile.nickname).toBe(NICK);
    await expect(settings.locator('.form-status')).toContainText('백업 파일을 내려받았어요');

    // 2) 기록 코드 만들기
    await settings.getByRole('button', { name: '기록 코드 만들기' }).click();
    const codeDialog = page.locator('dialog.modal--code');
    await expect(codeDialog).toBeVisible();
    await expect
      .poll(async () => codeDialog.locator('#record-code').inputValue(), { timeout: 8000 })
      .toMatch(/^MGK1P?:/);
    await codeDialog.getByRole('button', { name: '닫기' }).click();
    await expect(codeDialog).toBeHidden();

    // 3) 잘못된 내용은 거부하고, 백업 내용은 확인 후 덮어쓴다
    await page.getByRole('button', { name: '설정 열기' }).click();
    await settings.getByRole('button', { name: '기록 불러오기' }).click();
    const importDialog = page.locator('dialog.modal--import');
    await expect(importDialog).toBeVisible();
    await importDialog.locator('#import-text').fill('not a backup');
    await importDialog.getByRole('button', { name: '불러오기' }).click();
    await expect(importDialog.locator('#import-error')).toContainText('불러올 수 없는 형식');

    const imported = backupText.replace(NICK, '가져온고래');
    await importDialog.locator('#import-text').fill(imported);
    await importDialog.getByRole('button', { name: '불러오기' }).click();
    const confirm = page.locator('dialog.modal--confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('가져온고래');
    await confirm.getByRole('button', { name: '덮어쓰기' }).click();
    await expect(importDialog).toBeHidden();
    await expect(page.locator('.seat-card--me')).toContainText('가져온고래');
    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:profile') ?? 'null') as Record<string, unknown>,
    );
    expect(stored.nickname).toBe('가져온고래');
  });
});

test.describe('모각실 v2 — 테마·접근성 설정', () => {
  test('저조도·고대비·큰 글자를 저장하면 html 속성에 반영되고 axe 위반이 없다', async ({ page }) => {
    // 테마를 바꾸는 순간의 색 전환 중간값이 axe 검사에 잡히지 않도록 모션 줄이기로 전환을 끈다
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter2d(page);
    await page.getByRole('button', { name: '설정 열기' }).click();
    const settings = page.locator('dialog.modal--settings');
    await settings.locator('#set-theme').selectOption('dark');
    await settings.locator('#set-contrast').check();
    await settings.locator('#set-font').selectOption('large');
    await settings.locator('#set-room-theme').selectOption('library');
    await settings.getByRole('button', { name: '저장' }).click();
    await expect(settings).toBeHidden();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await expect(page.locator('html')).toHaveAttribute('data-font', 'large');
    const zoom = await page.evaluate(() => getComputedStyle(document.documentElement).zoom);
    expect(zoom).toBe('1.12');

    // 테마 전환 뒤 검사한다
    await page.waitForTimeout(200);
    const darkResults = await new AxeBuilder({ page }).analyze();
    expect(darkResults.violations).toEqual([]);

    await page.getByRole('button', { name: '설정 열기' }).click();
    await settings.locator('#set-theme').selectOption('light');
    await settings.locator('#set-contrast').uncheck();
    await settings.locator('#set-font').selectOption('normal');
    await settings.getByRole('button', { name: '저장' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'normal');
    await expect(page.locator('html')).toHaveAttribute('data-font', 'normal');
  });

  test('알림을 켜면 권한을 확인하고 설정에 저장한다', async ({ page }) => {
    await page.addInitScript(() => {
      // 헤드리스 브라우저는 알림 권한이 denied로 고정되므로 허용된 상태를 흉내 낸다
      Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true });
    });
    await enter2d(page);
    await page.getByRole('button', { name: '설정 열기' }).click();
    const settings = page.locator('dialog.modal--settings');
    await settings.locator('#set-notify').check();
    await settings.getByRole('button', { name: '저장' }).click();
    await expect(settings).toBeHidden();
    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem('mogaksil:v1:settings') ?? 'null') as Record<string, unknown>,
    );
    expect(stored.notifications).toBe(true);
  });
});

test.describe('모각실 v2 — 모바일 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('2D 교실과 기록 모달이 가로로 넘치지 않고 버튼이 44px 이상이다', async ({ page }) => {
    await enter2d(page);
    const metrics = await page.evaluate(() => ({
      innerW: window.innerWidth,
      scrollW: document.documentElement.scrollWidth,
      startH: document.querySelector('.hud__primary')?.getBoundingClientRect().height ?? 0,
    }));
    expect(metrics.scrollW).toBeLessThanOrEqual(metrics.innerW);
    expect(metrics.startH).toBeGreaterThanOrEqual(44);

    await page.getByRole('button', { name: '기록 보기', exact: true }).click();
    const stats = page.locator('dialog.modal--stats');
    await expect(stats).toBeVisible();
    const dialogMetrics = await page.evaluate(() => {
      const d = document.querySelector('dialog.modal--stats');
      return {
        rectW: d?.getBoundingClientRect().width ?? 0,
        right: d?.getBoundingClientRect().right ?? 0,
        innerW: window.innerWidth,
      };
    });
    expect(dialogMetrics.rectW).toBeLessThanOrEqual(dialogMetrics.innerW - 20);
    expect(dialogMetrics.right).toBeLessThanOrEqual(dialogMetrics.innerW);
    await expect(stats.locator('.heat-cell')).toHaveCount(28);
  });
});
