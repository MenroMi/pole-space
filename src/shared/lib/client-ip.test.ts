import { afterEach, describe, expect, it, vi } from 'vitest';

import { getClientIp } from './client-ip';

const headersWith = (value: string | null) => ({ get: () => value });

afterEach(() => vi.unstubAllEnvs());

describe('getClientIp', () => {
  it('takes the first hop of x-forwarded-for', () => {
    expect(getClientIp(headersWith(' 1.2.3.4 , 10.0.0.1'))).toBe('1.2.3.4');
  });

  it('falls back to RATELIMIT_FALLBACK_IP without the header', () => {
    vi.stubEnv('RATELIMIT_FALLBACK_IP', '9.9.9.9');
    expect(getClientIp(headersWith(null))).toBe('9.9.9.9');
  });

  it('returns an empty string when nothing is set', () => {
    vi.stubEnv('RATELIMIT_FALLBACK_IP', undefined);
    expect(getClientIp(headersWith(null))).toBe('');
  });
});
