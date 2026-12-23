import { expect, test, type Page } from '@playwright/test';

async function enter2d(page: Page, nickname: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('닉네임').fill(nickname);
  await page.getByRole('button', { name: '2D로 시작' }).click();
  await expect(page.locator('.seat-grid')).toBeVisible();
}

test.describe('모각실 Phase 2 — Firebase 실시간 방 (에뮬레이터)', () => {
  test('교사가 방을 만들고 학생이 코드로 입장해 상태·반응·잠금·닫기를 함께 쓴다', async ({
    browser,
  }) => {
    const teacherCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const studentCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const teacher = await teacherCtx.newPage();
    const student = await studentCtx.newPage();

    // 1) 교사: 방 만들기 → 교사 화면(코드·QR) 자동 열림
    await enter2d(teacher, '선생님');
    await teacher.getByRole('button', { name: '방 만들기·입장' }).click();
    const roomDialog = teacher.locator('dialog.modal--room');
    await expect(roomDialog).toBeVisible();
    await roomDialog.locator('#room-name').fill('2학년 3반 자습실');
    await roomDialog.getByRole('button', { name: '방 만들기', exact: true }).click();

    const host = teacher.locator('#host-dialog');
    await expect(host).toBeVisible({ timeout: 20_000 });
    const code = (await host.locator('.host-code').innerText()).trim();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    await expect(host.locator('.host-qr')).toBeVisible();
    await expect(host.locator('.host-info')).toContainText('참여 1명');
    await expect(teacher.locator('.room-chip')).toContainText('2학년 3반 자습실 · 1명');

    // 2) 학생: ?room=CODE 링크로 들어와 프로필을 만들면 자동 입장
    await student.goto(`/?room=${code}`);
    await student.getByLabel('닉네임').fill('친구하나');
    await student.getByRole('button', { name: '2D로 시작' }).click();
    await expect(student.locator('.seat-grid')).toBeVisible();
    await expect(student.locator('.room-chip')).toContainText('2명', { timeout: 20_000 });
    await expect(student.locator('.toast')).toContainText(/방에 들어왔어요|그 자리는 이미 사용 중/);

    const teacherSeat = await teacher.locator('.seat-card--me').getAttribute('data-seat');
    const studentSeat = await student.locator('.seat-card--me').getAttribute('data-seat');
    expect(studentSeat).not.toBe(teacherSeat);

    const studentCardOnTeacher = teacher.locator('.seat-card').filter({ hasText: '친구하나' });
    const teacherCardOnStudent = student.locator('.seat-card').filter({ hasText: '선생님' });
    await expect(studentCardOnTeacher).toBeVisible();
    await expect(teacherCardOnStudent).toBeVisible();
    await expect(host.locator('.host-info')).toContainText('참여 2명');
    await expect(host.locator('.host-participants')).toContainText('친구하나');

    // 3) 학생 집중 시작 → 교사 화면 카드에 상태와 남은 시간
    await student.locator('.hud__primary').click();
    await expect(student.locator('.hud')).toHaveAttribute('data-state', 'focusing');
    await expect(studentCardOnTeacher.locator('.seat-card__status')).toContainText('집중 중');
    await expect(studentCardOnTeacher.locator('.seat-card__time')).not.toBeEmpty();

    // 4) 응원 반응 → 상대 화면에 3초 말풍선, 10초 제한
    const cheerBtn = student.locator('.hud__react[aria-label="응원 반응 보내기"]');
    await cheerBtn.click();
    await expect(studentCardOnTeacher.locator('.seat-card__bubble')).toContainText('응원!');
    await expect(cheerBtn).toBeDisabled();

    // 5) 교사 화면: 익명 번호로 보기
    await host.locator('#host-anon').check();
    await expect(host.locator('.host-participants')).toContainText('참여자');
    await expect(host.locator('.host-participants')).not.toContainText('친구하나');
    await host.locator('#host-anon').uncheck();
    await expect(host.locator('.host-participants')).toContainText('친구하나');

    // 6) 방 잠금 → 세 번째 학생 입장 거절
    await host.getByRole('button', { name: '방 잠금' }).click();
    await expect(host.locator('.host-info')).toContainText('잠김');
    await host.locator('.modal__footer').getByRole('button', { name: '닫기', exact: true }).click();
    await expect(host).toBeHidden();

    const thirdCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const third = await thirdCtx.newPage();
    await third.goto(`/?room=${code}`);
    await third.getByLabel('닉네임').fill('늦은친구');
    await third.getByRole('button', { name: '2D로 시작' }).click();
    await expect(third.locator('.seat-grid')).toBeVisible();
    await expect(third.locator('.toast')).toContainText('방이 잠겨 있어요');
    await expect(third.locator('.room-chip')).toBeHidden();
    await thirdCtx.close();

    // 7) 방 닫기 → 남은 학생은 혼자 모드로 이어서 공부
    await expect(teacher.locator('.room-chip')).toBeVisible();
    await teacher.locator('.room-chip').click();
    const roomAgain = teacher.locator('dialog.modal--room');
    await roomAgain.getByRole('button', { name: '교사 화면 열기' }).click();
    await expect(host).toBeVisible();
    await expect(host.locator('.host-info')).toContainText('잠김');
    await host.getByRole('button', { name: '방 닫기' }).click();
    const confirm = teacher.locator('dialog.modal--confirm');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '방 닫기' }).click();
    await expect(host).toBeHidden();
    await expect(teacher.locator('.room-chip')).toBeHidden();
    await expect(student.locator('.room-chip')).toBeHidden();
    await expect(student.locator('.toast')).toContainText('방이 닫혀서');
    await expect(student.locator('.seat-card').filter({ hasText: '선생님' })).toHaveCount(0);
    await expect(student.locator('.seat-card--virtual')).toHaveCount(6);

    await teacherCtx.close();
    await studentCtx.close();
  });

  test('학생이 코드를 직접 입력해 입장하고, 방에서 나가면 혼자 모드로 돌아온다', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const hostPage = await hostCtx.newPage();
    await enter2d(hostPage, '방장');
    await hostPage.getByRole('button', { name: '방 만들기·입장' }).click();
    const roomDialog = hostPage.locator('dialog.modal--room');
    await roomDialog.locator('#room-name').fill('저녁 자습실');
    await roomDialog.getByRole('button', { name: '방 만들기', exact: true }).click();
    const host = hostPage.locator('#host-dialog');
    await expect(host).toBeVisible({ timeout: 20_000 });
    const code = (await host.locator('.host-code').innerText()).trim();
    await host.locator('.modal__footer').getByRole('button', { name: '닫기', exact: true }).click();

    const guestCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const guest = await guestCtx.newPage();
    await enter2d(guest, '직접입장');
    await guest.getByRole('button', { name: '방 만들기·입장' }).click();
    const guestDialog = guest.locator('dialog.modal--room');
    await expect(guestDialog).toBeVisible();
    await guestDialog.locator('#room-code').fill(code.toLowerCase());
    await expect(guestDialog.locator('#room-code')).toHaveValue(code);
    await guestDialog.getByRole('button', { name: '코드로 입장하기' }).click();
    await expect(guestDialog).toBeHidden();
    await expect(guest.locator('.room-chip')).toContainText('저녁 자습실 · 2명');

    // 방에 있는 동안에는 자리 바꾸기 불가 안내
    await guest.getByRole('button', { name: '자리 바꾸기' }).click();
    const blocked = guest.locator('dialog.modal--seat');
    await expect(blocked).toContainText('방에 있는 동안에는 자리를 바꿀 수 없어요');
    await blocked.getByRole('button', { name: '알겠어요' }).click();

    // 잘못된 코드는 안내
    const otherCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const other = await otherCtx.newPage();
    await enter2d(other, '길잃은친구');
    await other.getByRole('button', { name: '방 만들기·입장' }).click();
    const otherDialog = other.locator('dialog.modal--room');
    await otherDialog.locator('#room-code').fill('ZZZZZZ');
    await otherDialog.getByRole('button', { name: '코드로 입장하기' }).click();
    await expect(otherDialog.locator('.form-status').last()).toContainText('방을 찾지 못했어요');
    await otherCtx.close();

    // 게스트가 나가면 혼자 모드로 복귀, 방장에게서 게스트가 사라짐
    await guest.locator('.room-chip').click();
    const statusDialog = guest.locator('dialog.modal--room');
    await statusDialog.getByRole('button', { name: '방에서 나가기' }).click();
    await expect(guest.locator('.room-chip')).toBeHidden();
    await expect(guest.locator('.toast')).toContainText('방에서 나왔어요');
    await expect(guest.locator('.seat-card--virtual')).toHaveCount(6);
    await expect(hostPage.locator('.seat-card').filter({ hasText: '직접입장' })).toHaveCount(0);

    await hostCtx.close();
    await guestCtx.close();
  });
});
