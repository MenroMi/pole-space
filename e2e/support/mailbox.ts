import { expect, type APIRequestContext } from '@playwright/test';

import type { CapturedEmail } from '../fake-resend/server';

import { E2E_BASE_URL, FAKE_RESEND_URL } from './env';

export async function emailsTo(request: APIRequestContext, to: string): Promise<CapturedEmail[]> {
  const res = await request.get(`${FAKE_RESEND_URL}/emails`, { params: { to } });
  return (await res.json()) as CapturedEmail[];
}

export async function waitForEmail(request: APIRequestContext, to: string): Promise<CapturedEmail> {
  let emails: CapturedEmail[] = [];
  await expect
    .poll(
      async () => {
        emails = await emailsTo(request, to);
        return emails.length;
      },
      { message: `no email to ${to}`, timeout: 10_000 },
    )
    .toBeGreaterThan(0);
  return emails[emails.length - 1];
}

export function verifyLinkFrom(email: CapturedEmail): string {
  const prefix = `${E2E_BASE_URL}/api/auth/verify?token=`;
  const link = [...email.html.matchAll(/href="([^"]+)"/g)]
    .map((match) => match[1])
    .find((href) => href.startsWith(prefix));
  if (!link) throw new Error(`no ${prefix}… link in email "${email.subject}"`);
  return link;
}
