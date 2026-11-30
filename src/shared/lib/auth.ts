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
import { prisma } from './prisma';
import { signinRatelimit } from './ratelimit';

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

        if (!user) throw new Error("We couldn't find your account. Try signing up.");
        if (user.blockedAt) throw new Error('AccountBlocked');
        if (user.emailVerified === null) throw new Error(EMAIL_NOT_VERIFIED);
        if (!user.password) throw new Error('Please sign in with Google or Facebook');

        const valid = await bcrypt.compare(credentials.password as string, user.password);
        return valid ? user : null;
      },
    }),
  ],
  callbacks: {
    ...authBaseConfig.callbacks,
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
