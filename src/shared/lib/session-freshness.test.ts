import { describe, expect, it } from 'vitest';

import { signedInBeforePasswordChange } from './session-freshness';

describe('signedInBeforePasswordChange', () => {
  it('is false when the password was never changed', () => {
    expect(signedInBeforePasswordChange(1_000, null)).toBe(false);
    expect(signedInBeforePasswordChange(undefined, null)).toBe(false);
  });

  it('is true for a sign-in before the change', () => {
    expect(signedInBeforePasswordChange(1_000, new Date(2_000))).toBe(true);
  });

  it('treats a token without authTime as older than any change', () => {
    expect(signedInBeforePasswordChange(undefined, new Date(2_000))).toBe(true);
  });

  it('is false for a sign-in after the change', () => {
    expect(signedInBeforePasswordChange(3_000, new Date(2_000))).toBe(false);
  });
});
