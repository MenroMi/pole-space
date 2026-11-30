import { afterEach, describe, expect, it, vi } from 'vitest';

import { getClientIp } from './client-ip';

const headersWith = (values: Record<string, string>) => ({
  get: (name: string) => values[name.toLowerCase()] ?? null,
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('getClientIp', () => {
  it('takes the first hop of x-forwarded-for', () => {
    expect(getClientIp(headersWith({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' }))).toBe('1.2.3.4');
  });

  it('uses cf-connecting-ip when the request came from a Cloudflare IPv4 edge', () => {
    const headers = headersWith({ 'x-forwarded-for': '172.70.1.2', 'cf-connecting-ip': '5.6.7.8' });
    expect(getClientIp(headers)).toBe('5.6.7.8');
  });

  it('uses cf-connecting-ip when the request came from a Cloudflare IPv6 edge', () => {
    const headers = headersWith({
      'x-forwarded-for': '2a06:98c0:3600::103',
      'cf-connecting-ip': '2001:db8::1',
    });
    expect(getClientIp(headers)).toBe('2001:db8::1');
  });

  it('ignores cf-connecting-ip from a peer outside Cloudflare, since anyone can send it', () => {
    const headers = headersWith({ 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8' });
    expect(getClientIp(headers)).toBe('1.2.3.4');
  });

  it('keeps the Cloudflare peer when cf-connecting-ip is missing or not an IP', () => {
    expect(getClientIp(headersWith({ 'x-forwarded-for': '172.70.1.2' }))).toBe('172.70.1.2');
    expect(
      getClientIp(headersWith({ 'x-forwarded-for': '172.70.1.2', 'cf-connecting-ip': 'nope' })),
    ).toBe('172.70.1.2');
  });

  it('falls back to RATELIMIT_FALLBACK_IP without the header', () => {
    vi.stubEnv('RATELIMIT_FALLBACK_IP', '9.9.9.9');
    expect(getClientIp(headersWith({}))).toBe('9.9.9.9');
  });

  it('returns an empty string when nothing is set', () => {
    vi.stubEnv('RATELIMIT_FALLBACK_IP', undefined);
    expect(getClientIp(headersWith({}))).toBe('');
  });

  it('warns in production when no client IP header arrives', () => {
    vi.stubEnv('RATELIMIT_FALLBACK_IP', undefined);
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getClientIp(headersWith({}));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('x-forwarded-for'));
  });
});
