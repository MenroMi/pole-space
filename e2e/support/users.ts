import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';

export type TestUser = { firstName: string; lastName: string; email: string; password: string };

// A fresh address per test keeps tests independent without cleaning the DB between them.
export function newTestUser(): TestUser {
  return {
    firstName: 'Ewa',
    lastName: 'Testowa',
    email: `e2e-${randomUUID()}@example.test`,
    password: 'E2e-Passw0rd!',
  };
}

// A submit before React hydrates the form is a native GET that puts the password in the URL.
async function waitForFormHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const form = document.querySelector('form');
    return !!form && Object.keys(form).some((key) => key.startsWith('__reactProps$'));
  });
}

export async function signUp(page: Page, user: TestUser): Promise<void> {
  await page.goto('/pl/signup');
  await waitForFormHydration(page);
  await page.getByLabel('imię', { exact: true }).fill(user.firstName);
  await page.getByLabel('nazwisko', { exact: true }).fill(user.lastName);
  await page.getByLabel('adres e-mail', { exact: true }).fill(user.email);
  await page.getByLabel('hasło', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'zarejestruj się', exact: true }).click();
  await expect(page).toHaveURL(/\/pl\/verify-email\?sent=true$/);
}

export async function logIn(page: Page, user: TestUser): Promise<void> {
  await page.goto('/pl/login');
  await waitForFormHydration(page);
  await page.getByLabel('adres e-mail', { exact: true }).fill(user.email);
  await page.getByLabel('hasło', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'zaloguj się', exact: true }).click();
}
