import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN_EMAIL, loginAdmin, seedAdmin, signInWithEmulatorGoogle, startOnboarding2d } from './helpers';

test.describe('모각실 — 교사 Google 로그인·관리자 승인 (에뮬레이터)', () => {
  test.beforeAll(seedAdmin);

  test('미승인 교사가 사용 권한을 요청하고, 관리자가 승인하면 자동으로 자습실이 열린다', async ({
    browser,
  }) => {
    const teacherCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const teacher = await teacherCtx.newPage();
    const email = 'pending.teacher@gmail.com';

    await teacher.goto('/');
    await expect(teacher.locator('.gate__heading')).toHaveText('선생님 Google 로그인');
    await expect(teacher.locator('.gate')).toContainText('관리자가 등록한 Google 계정의 교사만');
    const gateAxe = await new AxeBuilder({ page: teacher }).analyze();
    expect(gateAxe.violations).toEqual([]);

    // 미승인 Google 계정으로 로그인 → 사용 권한 요청 알림이 자동으로 뜬다
    await signInWithEmulatorGoogle(teacher, email, '대기교사');
    const dialog = teacher.locator('dialog.modal--access-request');
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(dialog.locator('#access-request-title')).toHaveText(
      '관리자에게 사용 권한을 요청하겠습니까?',
    );
    await expect(dialog).toContainText('관리자에게 승인 요청을 보내요');

    // 취소하면 승인되지 않은 계정 안내와 다시 요청 버튼이 남는다
    await dialog.getByRole('button', { name: '취소', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(teacher.locator('.gate__heading')).toHaveText('아직 승인되지 않은 계정이에요');
    await expect(teacher.locator('.gate__account-email')).toHaveText(email);
    await expect(teacher.locator('#nickname')).toHaveCount(0);

    // 다시 요청 → '요청' 버튼을 누르면 승인 대기 상태가 된다
    await teacher.getByRole('button', { name: '관리자에게 사용 권한 요청' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '요청', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(teacher.locator('.gate__heading')).toHaveText('승인을 기다리고 있어요');
    await expect(teacher.locator('.gate__notice--pending')).toContainText('관리자에게 승인 요청을 보냈어요');
    await expect(teacher.locator('#nickname')).toHaveCount(0);
    await expect(teacher.locator('.seat-grid')).toHaveCount(0);

    // 관리자 페이지: 대기 요청이 보이고 승인할 수 있다
    const adminCtx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
    const admin = await adminCtx.newPage();
    await loginAdmin(admin);
    const pendingRow = admin.locator('#requests-list .admin-row').filter({ hasText: email });
    await expect(pendingRow).toBeVisible({ timeout: 15_000 });
    await expect(pendingRow).toContainText('대기교사');
    await expect(admin.locator('#requests-count')).toContainText('1건');

    const adminAxe = await new AxeBuilder({ page: admin }).analyze();
    expect(adminAxe.violations).toEqual([]);

    await pendingRow.getByRole('button', { name: '승인' }).click();
    await expect(admin.locator('#admin-status')).toContainText('교사로 승인했어요');
    await expect(admin.locator('#teachers-list')).toContainText(email);
    await expect(admin.locator('#requests-list')).not.toContainText(email);

    // 승인되면 대기 중이던 교사 화면이 저절로 자습실(온보딩)로 바뀐다
    await expect(teacher.locator('#nickname')).toBeVisible({ timeout: 15_000 });
    await expect(teacher.locator('.gate')).toHaveCount(0);
    await expect(teacher.locator('.eyebrow').first()).toContainText('교사 전용 자습실');

    await adminCtx.close();
    await teacherCtx.close();
  });

  test('관리자만 관리자 페이지를 쓰고, 교사 등록을 해제하면 그 교사는 바로 이용할 수 없다', async ({
    browser,
  }) => {
    const adminCtx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
    const admin = await adminCtx.newPage();
    const teacherEmail = 'revoke.teacher@gmail.com';

    await admin.goto('/admin.html');
    await expect(admin.locator('#admin-login-title')).toBeVisible();
    await signInWithEmulatorGoogle(admin, ADMIN_EMAIL, '관리자');
    await expect(admin.locator('#teachers-list')).toBeVisible({ timeout: 20_000 });

    // 잘못된 이메일·관리자 계정 안내
    await admin.locator('#teacher-email').fill('not-an-email');
    await admin.getByRole('button', { name: '교사 추가' }).click();
    await expect(admin.locator('#teacher-email-error')).toContainText('올바른 Google 이메일');
    await admin.locator('#teacher-email').fill(ADMIN_EMAIL);
    await admin.getByRole('button', { name: '교사 추가' }).click();
    await expect(admin.locator('#teacher-email-error')).toContainText('관리자 계정은 항상 허용');

    // 교사 등록
    await admin.locator('#teacher-email').fill(teacherEmail);
    await admin.getByRole('button', { name: '교사 추가' }).click();
    await expect(admin.locator('#admin-status')).toContainText('교사로 등록했어요');
    const teacherRow = admin.locator('#teachers-list .admin-row').filter({ hasText: teacherEmail });
    await expect(teacherRow).toBeVisible();

    // 교사 계정으로는 관리자 페이지를 쓸 수 없다
    const teacherCtx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const teacher = await teacherCtx.newPage();
    await teacher.goto('/admin.html');
    await signInWithEmulatorGoogle(teacher, teacherEmail, '해제될 교사');

    await expect(teacher.locator('#admin-denied-title')).toHaveText('관리자 계정이 아니에요', {
      timeout: 15_000,
    });
    await expect(teacher.locator('.admin-account__email')).toHaveText(teacherEmail);
    await expect(teacher.locator('#teachers-list')).toHaveCount(0);
    const deniedAxe = await new AxeBuilder({ page: teacher }).analyze();
    expect(deniedAxe.violations).toEqual([]);

    // 같은 브라우저에서 메인 사이트로 가면 등록된 교사라서 통과한다
    await teacher.goto('/');
    await startOnboarding2d(teacher, '해제될 교사');
    await expect(teacher.locator('.topbar')).toContainText('모각실');
    await expect(teacher.locator('.seat-grid')).toBeVisible();

    // 관리자가 교사 등록을 해제하면 교사 화면이 바로 잠기고 안내가 뜬다
    await teacherRow.getByRole('button', { name: '삭제' }).click();
    await teacherRow.getByRole('button', { name: '정말 삭제' }).click();
    await expect(admin.locator('#admin-status')).toContainText('이용 권한을 해제했어요');
    await expect(admin.locator('#teachers-list')).not.toContainText(teacherEmail);

    await expect(teacher.locator('.gate__heading')).toHaveText('선생님 Google 로그인', {
      timeout: 15_000,
    });
    await expect(teacher.locator('.gate')).toContainText('관리자에 의해 이용 권한이 해제됐어요');
    await expect(teacher.locator('.seat-grid')).toHaveCount(0);

    // 해제된 계정으로 다시 로그인하면 다시 승인 요청을 받는다
    await signInWithEmulatorGoogle(teacher, teacherEmail, '해제될 교사');
    await expect(teacher.locator('dialog.modal--access-request')).toBeVisible({ timeout: 15_000 });
    await expect(teacher.locator('#access-request-title')).toHaveText(
      '관리자에게 사용 권한을 요청하겠습니까?',
    );

    await teacherCtx.close();
    await adminCtx.close();
  });
});
