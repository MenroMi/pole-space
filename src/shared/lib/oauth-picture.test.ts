import { describe, expect, it } from 'vitest';

import { getOAuthPicture } from './oauth-picture';

describe('getOAuthPicture', () => {
  it('returns a Google string picture', () => {
    expect(getOAuthPicture({ picture: 'https://g/p.jpg' })).toBe('https://g/p.jpg');
  });

  it('returns the nested Facebook picture url', () => {
    expect(getOAuthPicture({ picture: { data: { url: 'https://fb/p.jpg' } } })).toBe(
      'https://fb/p.jpg',
    );
  });

  it('returns null for missing or malformed pictures', () => {
    expect(getOAuthPicture(undefined)).toBeNull();
    expect(getOAuthPicture({ picture: null })).toBeNull();
    expect(getOAuthPicture({ picture: { data: {} } })).toBeNull();
  });
});
