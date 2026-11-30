import { afterEach, describe, expect, it, vi } from 'vitest';

import { isSessionEndedSearch, sessionEndedOnServer } from './session-ended';

const respond = (body: unknown, ok = true) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => body }));

afterEach(() => vi.unstubAllGlobals());

describe('isSessionEndedSearch', () => {
  it('spots the marker among other params', () => {
    expect(isSessionEndedSearch('?callbackUrl=%2Fpl&session=ended')).toBe(true);
  });

  it('ignores other values', () => {
    expect(isSessionEndedSearch('?session=active')).toBe(false);
  });
});

describe('sessionEndedOnServer', () => {
  it('is true when the auth endpoint answers with no session', async () => {
    respond(null);
    expect(await sessionEndedOnServer()).toBe(true);
    expect(fetch).toHaveBeenCalledWith('/api/auth/session', { cache: 'no-store' });
  });

  it('is false while the session is still valid', async () => {
    respond({ user: { id: 'u1' } });
    expect(await sessionEndedOnServer()).toBe(false);
  });

  it('is false on an error response, which proves nothing about the session', async () => {
    respond({ message: 'server error' }, false);
    expect(await sessionEndedOnServer()).toBe(false);
  });

  it('is false when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await sessionEndedOnServer()).toBe(false);
  });
});
