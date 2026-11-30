import type { DefaultSession } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: DefaultSession['user'] & { role?: string; blockedAt?: string | null; authTime?: number };
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    role?: string;
    picture?: string | null;
    blockedAt?: string | null;
    /** Sign-in time in ms; unlike `iat` it isn't refreshed with the session. */
    authTime?: number;
  }
}
