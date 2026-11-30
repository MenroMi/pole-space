import { describe, it, expect } from 'vitest';

import { assertSafeToWipe } from './wipe-guard';

const DEV = 'postgresql://u:p@ep-dev-1.neon.tech/neondb?sslmode=verify-full';
const PROD = 'postgresql://u:p@ep-prod-2.neon.tech/neondb?sslmode=verify-full';

describe('assertSafeToWipe', () => {
  it('returns the host when the confirmation matches and no prod URL is set', () => {
    expect(assertSafeToWipe({ databaseUrl: DEV, confirmHost: 'ep-dev-1.neon.tech' })).toBe(
      'ep-dev-1.neon.tech',
    );
  });

  it('refuses without a confirmation and names the host to confirm', () => {
    expect(() => assertSafeToWipe({ databaseUrl: DEV })).toThrow(
      'SEED_CONFIRM_HOST=ep-dev-1.neon.tech',
    );
  });

  it('refuses when the confirmation names another host', () => {
    expect(() =>
      assertSafeToWipe({ databaseUrl: DEV, confirmHost: 'ep-prod-2.neon.tech' }),
    ).toThrow('SEED_CONFIRM_HOST=ep-dev-1.neon.tech');
  });

  it('refuses the prod database even when it is confirmed', () => {
    expect(() =>
      assertSafeToWipe({
        databaseUrl: PROD,
        prodDatabaseUrl: PROD,
        confirmHost: 'ep-prod-2.neon.tech',
      }),
    ).toThrow(/production/i);
  });

  it('treats a pooler URL of the prod endpoint as prod', () => {
    expect(() =>
      assertSafeToWipe({
        databaseUrl: 'postgresql://u:p@ep-prod-2-pooler.neon.tech/neondb',
        prodDatabaseUrl: PROD,
        confirmHost: 'ep-prod-2-pooler.neon.tech',
      }),
    ).toThrow(/production/i);
  });

  it('allows a confirmed non-prod database when a prod URL is set', () => {
    expect(
      assertSafeToWipe({
        databaseUrl: DEV,
        prodDatabaseUrl: PROD,
        confirmHost: 'ep-dev-1.neon.tech',
      }),
    ).toBe('ep-dev-1.neon.tech');
  });

  it('refuses a URL it cannot parse', () => {
    expect(() => assertSafeToWipe({ databaseUrl: 'not a url', confirmHost: 'x' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
