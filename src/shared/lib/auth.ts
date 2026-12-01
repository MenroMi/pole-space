import { PrismaAdapter } from '@auth/prisma-adapter';
import bcrypt from 'bcryptjs';
import NextAuth, { type NextAuthConfig } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Facebook from 'next-auth/providers/facebook';
import Google from 'next-auth/providers/google';

import { authBaseConfig } from './auth.config';
import { EMAIL_NOT_VERIFIED, SERVICE_UNAVAILABLE, TOO_MANY_REQUESTS } from './error-codes';
import { normalizeEmail } from './normalize-email';
import { getOAuthPicture } from './oauth-picture';
import { DUMMY_PASSWORD_HASH } from './password-hash';
import { prisma } from './prisma';
import { signinRatelimit } from './ratelimit';
import { findSessionAccount, isSessionAccountActive } from './session-account';

const baseAdapter = PrismaAdapter(prisma);

export const authConfig = {
  ...authBaseConfig,
  adapter: {
    ...baseAdapter,
    // Our schema uses firstName instead of the standard NextAuth 'name' field
    createUser: (user: Parameters<NonNullable<typeof baseAdapter.createUser>>[0]) => {
      const { name, ...rest } = user;
      return baseAdapter.createUser!({
        ...rest,
        email: normalizeEmail(rest.email),
        firstName: name ?? null,
      } as typeof user);
    },
    // OAuth providers may return a mixed-case email; without this it misses the lowercased row and creates a duplicate.
    getUserByEmail: (email: string) => baseAdapter.getUserByEmail!(normalizeEmail(email)),
  },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Facebook({
      clientId: process.env.FACEBOOK_CLIENT_ID!,
      clientSecret: process.env.FACEBOOK_CLIENT_SECRET!,
    }),
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = normalizeEmail(credentials.email as string);
        const limit = await signinRatelimit.limit(email);
        if (limit.unavailable) throw new Error(SERVICE_UNAVAILABLE);
        if (!limit.success) throw new Error(TOO_MANY_REQUESTS);

        const user = await prisma.user.findUnique({ where: { email } });
        // Unknown and OAuth-only accounts still pay for one bcrypt compare, so timing doesn't tell them apart.
        const valid = await bcrypt.compare(
          credentials.password as string,
          user?.password ?? DUMMY_PASSWORD_HASH,
        );
        if (!user?.password || !valid) return null;

        // Account state is only revealed to someone who already knows the password.
        if (user.blockedAt) throw new Error('AccountBlocked');
        if (user.emailVerified === null) throw new Error(EMAIL_NOT_VERIFIED);
        return user;
      },
    }),
  ],
  callbacks: {
    ...authBaseConfig.callbacks,
    async jwt(params) {
      const token = await authBaseConfig.callbacks.jwt(params);
      // Returning null makes next-auth clear the session cookie; sign-in itself was just checked by authorize/signIn.
      if (params.user || !token.sub) return token;
      try {
        const account = await findSessionAccount(token.sub);
        if (!isSessionAccountActive(account, token.authTime)) return null;
        // An admin can change the role after sign-in; the row is already loaded, so keep the token in step.
        token.role = account.role;
        return token;
      } catch (err) {
        // A thrown error would also clear the cookie, signing everyone out during a DB outage; guarded actions re-check.
        console.error('[auth] session check failed:', err);
        return token;
      }
    },
    async signIn({ user, account, profile }) {
      if ((account?.type === 'oidc' || account?.type === 'oauth') && user.email) {
        const email = normalizeEmail(user.email);
        try {
          const existing = await prisma.user.findUnique({
            where: { email },
            select: { firstName: true, image: true, blockedAt: true },
          });
          if (existing?.blockedAt) return '/login?error=AccountBlocked';
          if (existing) {
            const updates: { firstName?: string; image?: string } = {};
            if (!existing.firstName && profile?.name) {
              updates.firstName = profile.name;
            }
            const picture = getOAuthPicture(profile);
            if (picture && !existing.image) updates.image = picture;
            if (Object.keys(updates).length > 0) {
              await prisma.user.update({ where: { email }, data: updates });
            }
          }
        } catch (err) {
          console.error('[signIn] profile sync failed:', err);
        }
      }
      return true;
    },
  },
} satisfies NextAuthConfig;

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
