# Pole Space (pole-dance-catalog)

A bilingual (Polish / English) catalog of pole dance moves: browse and filter moves, watch them with step timestamps, track learning progress, keep favourites and a daily streak. Admins manage moves, tags and users.

Live: [pole-space.com](https://pole-space.com)

## Stack

- **Next.js 16** (App Router, Server Actions, `src/proxy.ts`) and React 19
- **Prisma 7** on **PostgreSQL** (Neon)
- **Auth.js** (`next-auth` v5): email + password, Google, Facebook (behind a flag)
- **next-intl** v4 for `pl` (default) and `en`
- **Tailwind CSS v4**, Radix UI, framer-motion
- **Upstash Redis** rate limiting, **Resend** email, **Cloudinary** images
- **Vitest** + Testing Library

## Getting started

Requires Node.js 22+ and **npm** (the project uses npm only, with exact version pins).

```bash
npm ci
cp .env.example .env.local   # then fill in the values below
cp .env.example .env         # Prisma CLI reads DATABASE_URL from .env
npx prisma migrate deploy    # apply migrations to DATABASE_URL
npm run dev                  # http://localhost:3000
```

Prisma CLI commands read `DATABASE_URL` from `.env` (via `prisma.config.ts`), while Next.js reads `.env.local`. Keep both pointing at the same **development** database.

### Environment variables

| Variable                                                               | Purpose                                                                                         |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                         | PostgreSQL connection string                                                                    |
| `NEXTAUTH_SECRET`, `NEXTAUTH_URL`                                      | Auth.js session signing and base URL                                                            |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                             | Google sign-in                                                                                  |
| `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`                         | Facebook sign-in, shown only when `NEXT_PUBLIC_FACEBOOK_ENABLED=true`                           |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Move images and avatars                                                                         |
| `RESEND_API_KEY`, `RESEND_FROM`                                        | Verification and password-reset emails                                                          |
| `NOMINATIM_USER_AGENT`                                                 | Reverse geocoding for the profile location                                                      |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                   | Rate limiting. Without them every request is allowed; production logs an error at server start. |
| `RATELIMIT_FALLBACK_IP`                                                | Rate-limit key when `x-forwarded-for` is missing (local dev)                                    |

### Seed data

Seeds live in `prisma/` and run with `npx tsx`, e.g. `npx tsx prisma/seed.ts` (moves), then `seed-tags.ts`, `seed-move-detail.ts`, `seed-coach-notes.ts`. `seed-progress.ts` needs `SEED_USER_EMAIL`.

> `prisma/seed.ts` wipes every move, progress row and favourite on the target database first. It refuses to run until you confirm the host it prints: `SEED_CONFIRM_HOST=<host> npx tsx prisma/seed.ts`. If `PROD_DATABASE_URL` is set, it also refuses that database, even when confirmed.

## Scripts

| Command                                  | What it does                           |
| ---------------------------------------- | -------------------------------------- |
| `npm run dev`                            | Dev server                             |
| `npm run build` / `npm start`            | Production build and server            |
| `npm run test` / `npm run test:run`      | Vitest in watch mode / once            |
| `npm run typecheck`                      | `tsc --noEmit`                         |
| `npm run lint` / `npm run format`        | ESLint / Prettier                      |
| `npm run e2e:db` / `npm run e2e:db:down` | Start / stop the e2e Postgres (Docker) |
| `npm run test:e2e`                       | Playwright e2e tests                   |

### E2E tests

Needs Docker. Run `npm run e2e:db`, then `npm run test:e2e`. Playwright builds the app and serves it on
`http://127.0.0.1:3100` against a throwaway Postgres on `127.0.0.1:5433` and a fake Resend on
`127.0.0.1:3101`, so no real email, Neon, Upstash or OAuth is touched. Values from `.env.local` are never
used: the run fails if an env file has a key that `e2e/support/env.ts` doesn't override, so add new keys
there. Report: `npx playwright show-report`.

## Project layout

```
src/
  app/[locale]/     routes: (main) catalog, moves, profile; (auth) login, signup…; admin
  app/api/          route handlers (auth, email verification, geocode)
  features/         admin, auth, catalog, moves, profile: actions, components, lib
  shared/           shared components, hooks, lib (auth, prisma, ratelimit…), types
  i18n/             routing, navigation and pl/en messages
  proxy.ts          locale routing and route protection (Next 16's Middleware)
prisma/             schema, migrations, seed scripts
docs/               backlog (todos.md), design specs and plans
```

## Deployment

Vercel builds with `npm run vercel-build` (`prisma generate && prisma migrate deploy && next build`), so each deploy applies pending migrations to its own database.

- `develop` → dev environment `dev.pole-space.com` (behind Cloudflare Access)
- `main` → production `pole-space.com`

Open work and known issues are tracked in [`docs/todos.md`](docs/todos.md).
