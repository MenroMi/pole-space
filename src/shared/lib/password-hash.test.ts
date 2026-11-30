import bcrypt from 'bcryptjs';
import { describe, expect, it } from 'vitest';

import { BCRYPT_COST, DUMMY_PASSWORD_HASH } from './password-hash';

describe('DUMMY_PASSWORD_HASH', () => {
  it('uses the same cost as real password hashes, so a dummy compare takes as long', () => {
    expect(bcrypt.getRounds(DUMMY_PASSWORD_HASH)).toBe(BCRYPT_COST);
  });
});
