import { describe, it, expect } from 'vitest';

import { loginSchema, signupSchema } from './validation';

describe('loginSchema', () => {
  it('accepts valid email and password', () => {
    const result = loginSchema.safeParse({ email: 'a@b.com', password: 'secret' });
    expect(result.success).toBe(true);
  });

  it('rejects missing password', () => {
    const result = loginSchema.safeParse({ email: 'a@b.com', password: '' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain('password');
  });

  it('rejects invalid email', () => {
    const result = loginSchema.safeParse({ email: 'not-an-email', password: 'secret' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain('email');
  });
});

describe('signupSchema', () => {
  const VALID = {
    firstName: 'Alice',
    lastName: 'Smith',
    email: 'a@b.com',
    password: 'Password1!',
  };

  it('accepts valid firstName, lastName, email, and password', () => {
    expect(signupSchema.safeParse(VALID).success).toBe(true);
  });

  describe('firstName', () => {
    it('rejects missing firstName', () => {
      const result = signupSchema.safeParse({ ...VALID, firstName: '' });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toContain('firstName');
    });

    it('shows correct message for missing firstName', () => {
      const result = signupSchema.safeParse({ ...VALID, firstName: '' });
      expect(result.error?.issues[0].message).toBe('First name is required');
    });

    it('rejects firstName longer than 50 characters', () => {
      const result = signupSchema.safeParse({ ...VALID, firstName: 'A'.repeat(51) });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe('First name is too long');
    });
  });

  describe('lastName', () => {
    it('rejects missing lastName', () => {
      const result = signupSchema.safeParse({ ...VALID, lastName: '' });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toContain('lastName');
    });

    it('shows correct message for missing lastName', () => {
      const result = signupSchema.safeParse({ ...VALID, lastName: '' });
      expect(result.error?.issues[0].message).toBe('Last name is required');
    });

    it('rejects lastName longer than 50 characters', () => {
      const result = signupSchema.safeParse({ ...VALID, lastName: 'A'.repeat(51) });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe('Last name is too long');
    });
  });

  describe('email', () => {
    it('rejects invalid email', () => {
      const result = signupSchema.safeParse({ ...VALID, email: 'bad' });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toContain('email');
    });
  });

  describe('password', () => {
    it('rejects password shorter than 8 characters', () => {
      const result = signupSchema.safeParse({ ...VALID, password: 'Ab1!' });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe('Password must be at least 8 characters');
    });

    it('rejects password without uppercase letter', () => {
      const result = signupSchema.safeParse({ ...VALID, password: 'password1!' });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toContain(
        'Must contain at least one uppercase letter',
      );
    });

    it('rejects password without lowercase letter', () => {
      const result = signupSchema.safeParse({ ...VALID, password: 'PASSWORD1!' });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toContain(
        'Must contain at least one lowercase letter',
      );
    });

    it('rejects password without a number', () => {
      const result = signupSchema.safeParse({ ...VALID, password: 'Password!' });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toContain(
        'Must contain at least one number',
      );
    });

    it('rejects password without a special character', () => {
      const result = signupSchema.safeParse({ ...VALID, password: 'Password1' });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toContain(
        'Must contain at least one special character',
      );
    });

    it('reports all failing rules at once', () => {
      const result = signupSchema.safeParse({ ...VALID, password: 'alllower1' });
      expect(result.success).toBe(false);
      const messages = result.error?.issues.map((i) => i.message) ?? [];
      expect(messages).toContain('Must contain at least one uppercase letter');
      expect(messages).toContain('Must contain at least one special character');
    });
  });
});

describe('email normalization', () => {
  it('trims and lowercases the email in login and signup', () => {
    const login = loginSchema.parse({ email: '  Anna@Example.COM ', password: 'x' });
    expect(login.email).toBe('anna@example.com');
    const signup = signupSchema.parse({
      firstName: 'Anna',
      lastName: 'K',
      email: ' Anna@Example.COM',
      password: 'Password1!',
    });
    expect(signup.email).toBe('anna@example.com');
  });
});
