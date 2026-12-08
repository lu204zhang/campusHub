import { expect, test } from '@playwright/test';

import { e2eAccount, signIn } from './support/session.ts';

test.describe('CampusHub smoke test', () => {
  test('signs in and lists the tenant resources from the API', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'CampusHub' })).toBeVisible();

    await signIn(page, e2eAccount('tenant-a', 'student-1'));

    const resourceNames = page.getByRole('article').getByRole('heading', { level: 3 });
    await expect(resourceNames).toHaveText(['3D Printer', 'Chemistry Lab', 'Study Room 101']);
  });

  test('does not show resources that belong to another tenant', async ({ page }) => {
    await page.goto('/');
    await signIn(page, e2eAccount('tenant-a', 'student-1'));

    await expect(page.getByRole('heading', { level: 3, name: 'Study Room 101' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Other Tenant Room' })).toHaveCount(0);
  });
});
