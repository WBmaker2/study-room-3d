import { expect, test } from '@playwright/test';
import { ADMIN_EMAIL, seedAdmin, closeRoomAsHost, enterGuest2d, loginAdmin, loginTeacher2d } from './helpers';

test.describe('모각실 Phase 2 — Firebase 실시간 방 (에뮬레이터)', () => {
  test.beforeAll(seedAdmin);

  test('관리자 교사가 방을 만들고 학생이 방 링크로 입장해 상태·반응·잠금·닫기를 함께 쓴다', async ({
    browser,
  }) => {
    const teacherCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const studentCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const teacher = await teacherCtx.newPage();
    const student = await studentCtx.newPage();

    // 1) 관리자 계정으로 교사 로그인 → 방 만들기 → 교사 화면(코드·QR) 자동 열림
    await loginTeacher2d(teacher, ADMIN_EMAIL, '선생님', '관리자');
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

    // 2) 학생: ?room=CODE 링크로 들어와 프로필을 만들면 자동 입장 (교사 로그인 없음)
    await enterGuest2d(student, code, '친구하나');
    await expect(student.locator('.gate')).toHaveCount(0);
    await expect(student.locator('.room-chip')).toContainText('2명', { timeout: 20_000 });
    await expect(student.locator('.toast')).toContainText(/방에 들어왔어요|그 자리는 이미 사용 중/);
    // 학생 모드에서는 방 만들기 버튼이 보이지 않는다
    await expect(student.getByRole('button', { name: '방 만들기·입장' })).toBeHidden();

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

    // 6) 방 잠금 → 세 번째 학생은 방 링크로 들어와도 잠김 안내만 보고 입장하지 못한다
    await host.getByRole('button', { name: '방 잠금' }).click();
    await expect(host.locator('.host-info')).toContainText('잠김');
    await host.locator('.modal__footer').getByRole('button', { name: '닫기', exact: true }).click();
    await expect(host).toBeHidden();

    const thirdCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const third = await thirdCtx.newPage();
    await third.goto(`/?room=${code}`);
    await expect(third.locator('#app')).toContainText('방이 잠겨 있어요', { timeout: 15_000 });
    await expect(third.locator('.seat-grid')).toHaveCount(0);
    await expect(third.locator('#nickname')).toHaveCount(0);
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

  test('관리자가 등록한 교사가 방을 만들고, 학생이 링크로 입장·퇴장하며 없는 방 링크는 막힌다', async ({
    browser,
  }) => {
    // 1) 관리자 페이지에서 교사를 등록한다
    const adminCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const admin = await adminCtx.newPage();
    await loginAdmin(admin);
    await admin.locator('#teacher-email').fill('room.teacher@gmail.com');
    await admin.getByRole('button', { name: '교사 추가' }).click();
    await expect(admin.locator('#admin-status')).toContainText('교사로 등록했어요');
    await expect(admin.locator('#teachers-list')).toContainText('room.teacher@gmail.com');
    await adminCtx.close();

    // 2) 등록된 교사가 방을 만든다
    const teacherCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const hostPage = await teacherCtx.newPage();
    await loginTeacher2d(hostPage, 'room.teacher@gmail.com', '방장', '담임교사');
    await hostPage.getByRole('button', { name: '방 만들기·입장' }).click();
    const roomDialog = hostPage.locator('dialog.modal--room');
    await roomDialog.locator('#room-name').fill('저녁 자습실');
    await roomDialog.getByRole('button', { name: '방 만들기', exact: true }).click();
    const host = hostPage.locator('#host-dialog');
    await expect(host).toBeVisible({ timeout: 20_000 });
    const code = (await host.locator('.host-code').innerText()).trim();
    await host.locator('.modal__footer').getByRole('button', { name: '닫기', exact: true }).click();

    // 3) 학생이 방 링크로 입장한다
    const guestCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const guest = await guestCtx.newPage();
    await enterGuest2d(guest, code, '직접입장');
    await expect(guest.locator('.room-chip')).toContainText('저녁 자습실 · 2명');

    // 방에 있는 동안에는 자리 바꾸기 불가 안내
    await guest.getByRole('button', { name: '자리 바꾸기' }).click();
    const blocked = guest.locator('dialog.modal--seat');
    await expect(blocked).toContainText('방에 있는 동안에는 자리를 바꿀 수 없어요');
    await blocked.getByRole('button', { name: '알겠어요' }).click();

    // 4) 학생이 나가면 혼자 모드로 복귀, 방장에게서 학생이 사라짐
    await guest.locator('.room-chip').click();
    const statusDialog = guest.locator('dialog.modal--room');
    await statusDialog.getByRole('button', { name: '방에서 나가기' }).click();
    await expect(guest.locator('.room-chip')).toBeHidden();
    await expect(guest.locator('.toast')).toContainText('방에서 나왔어요');
    await expect(guest.locator('.seat-card--virtual')).toHaveCount(6);
    await expect(hostPage.locator('.seat-card').filter({ hasText: '직접입장' })).toHaveCount(0);
    await expect(hostPage.locator('.room-chip')).toContainText('저녁 자습실 · 1명');

    // 5) 없는 방 코드·잘못된 방 링크로는 자습실에 들어가지 못한다
    const missingCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const missing = await missingCtx.newPage();
    await missing.goto('/?room=ZZZZZZ');
    await expect(missing.locator('.gate__heading')).toHaveText('방을 찾지 못했어요', {
      timeout: 15_000,
    });
    await expect(missing.locator('.seat-grid')).toHaveCount(0);
    await missing.goto('/?room=bad');
    await expect(missing.locator('.gate__heading')).toHaveText('방 코드를 확인해 주세요');
    await expect(missing.locator('.seat-grid')).toHaveCount(0);
    await missingCtx.close();

    // 정리: 방장이 방을 닫는다
    await closeRoomAsHost(hostPage);
    await expect(hostPage.locator('.room-chip')).toBeHidden();

    await teacherCtx.close();
    await guestCtx.close();
  });
});
