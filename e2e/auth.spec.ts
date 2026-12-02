import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { emailsTo, verifyLinkFrom, waitForEmail } from './support/mailbox';
import { logIn, newTestUser, signUp, type TestUser } from './support/users';

const LOGIN_FROM_PROFILE = /\/pl\/login\?callbackUrl=%2Fpl%2Fprofile$/;

async function signUpVerified(page: Page, request: APIRequestContext): Promise<TestUser> {
  const user = newTestUser();
  await signUp(page, user);
  await page.goto(verifyLinkFrom(await waitForEmail(request, user.email)));
  await expect(page).toHaveURL(/\/pl\/login\?verified=true$/);
  return user;
}

test('signed-out visit to the profile redirects to login with callbackUrl', async ({ page }) => {
  await page.goto('/pl/profile');
  await expect(page).toHaveURL(LOGIN_FROM_PROFILE);
  await expect(page.getByRole('heading', { name: 'witaj ponownie.' })).toBeVisible();
});

test('sign up, verify by email, sign in, open the profile', async ({ page, request }) => {
  const user = newTestUser();
  await signUp(page, user);
  await expect(page.getByRole('heading', { name: 'sprawdź swoją skrzynkę.' })).toBeVisible();

  const email = await waitForEmail(request, user.email);
  expect(await emailsTo(request, user.email)).toHaveLength(1);
  expect(email.to).toEqual([user.email]);
  expect(email.subject).toBe('Zweryfikuj swój e-mail — Pole Space');
  const link = verifyLinkFrom(email);
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:3100\/api\/auth\/verify\?token=[0-9a-f-]{36}$/);

  await page.goto(link);
  await expect(page).toHaveURL(/\/pl\/login\?verified=true$/);
  await expect(page.getByText('Email zweryfikowany — zaloguj się.')).toBeVisible();

  await logIn(page, user);
  await expect(page).toHaveURL(/\/pl\/catalog/);
  await page.goto('/pl/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Ewa Testowa' })).toBeVisible();
});

test('sign-in before verifying shows the verify message with a resend link', async ({ page }) => {
  const user = newTestUser();
  await signUp(page, user);
  await logIn(page, user);
  // Next's route announcer is an empty role="alert" too, so narrow by text.
  await expect(
    page.getByRole('alert').filter({ hasText: 'Najpierw zweryfikuj swój adres e-mail.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'wyślij email weryfikacyjny ponownie' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/pl\/login/);
});

test('after sign-out the profile redirects to login again', async ({ page, request }) => {
  const user = await signUpVerified(page, request);
  await logIn(page, user);
  await expect(page).toHaveURL(/\/pl\/catalog/);

  await page.getByRole('button', { name: 'Menu konta' }).click();
  await page.getByRole('menuitem', { name: 'Wyloguj się' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Wyloguj się' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/pl/catalog'));

  await page.goto('/pl/profile');
  await expect(page).toHaveURL(LOGIN_FROM_PROFILE);
});
