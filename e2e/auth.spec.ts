import { expect, test } from '@playwright/test';

test('signed-out visit to the profile redirects to login with callbackUrl', async ({ page }) => {
  await page.goto('/pl/profile');
  await expect(page).toHaveURL(/\/pl\/login\?callbackUrl=%2Fpl%2Fprofile$/);
  await expect(page.getByRole('heading', { name: 'witaj ponownie.' })).toBeVisible();
});
