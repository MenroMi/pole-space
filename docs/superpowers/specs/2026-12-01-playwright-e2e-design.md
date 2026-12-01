# Playwright e2e (auth smoke set) — Design

**Date:** 2026-12-01
**Status:** Draft, awaiting approval
**Stack:** Next.js 16.4.5, next-auth 5.0.0-beta.32, Prisma 7.10.1, resend 6.12.0, Node 24

## Why

The auth flow has no browser-level coverage. Recent bugs sat at the seams unit tests can't see:
#7 (the resend-verification UI never showed, unit tests mocked the same wrong string), and the
session / proxy / redirect fixes #30, #41, #49, #50. `develop` auto-deploys to `dev.pole-space.com`,
so a regression should be caught before the PR is merged, not before the release.

## Goals

- Playwright installed (exact version, npm), runnable locally with one command.
- A short smoke set of critical auth scenarios that runs on every PR to `develop` / `main` as its own CI job.
- Tests touch no external service: no Neon, no Resend, no Upstash, no Google.

## Non-goals

- Catalog, favourites, progress, admin, avatar upload: added later, one by one.
- OAuth (Google / Facebook).
- Firefox / WebKit, mobile viewports, visual snapshots.
- Nightly / pre-release runs (only if the PR set ever gets too slow).

## Anti-goals

- Flaky tests that get re-run blindly. Few tests, own clean DB, no network, role/text selectors.
- Any e2e-only switch in app code that could disable a real feature if it leaked into Vercel env.
- Any chance of running against the Neon dev DB (the user is sensitive to DB cost and junk rows).

## Approaches (how the test gets the verification link)

|                | Approach                                                                                                                                                                                                                       | Trade-off                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| **A (picked)** | Fake Resend: a small local HTTP server; the app is pointed at it via `RESEND_BASE_URL` (read by the SDK at `node_modules/resend/dist/index.mjs:1041`). The test fetches the captured email and follows the link from its HTML. | No app code change; the email itself is checked (sent, right recipient, link to the right host). A bit more test infrastructure. |
| B              | Env flag that skips sending + test reads the token from `VerificationToken` via Prisma.                                                                                                                                        | Simpler test, but a production switch that silently breaks signup if set on Vercel; email content untested.                      |
| C              | Real test inbox (Mailosaur etc.)                                                                                                                                                                                               | Paid external service, network-dependent. Dropped.                                                                               |

The user picked **A**.

## Decisions

- **Server:** `next build` + `next start` (Next's guide recommends testing the production build; `next dev`
  compiles routes on first hit and times out tests). Port **3100**, so it doesn't clash with the user's dev
  server on 3000. Playwright `webServer` starts it.
- **Env isolation:** the e2e server gets every relevant variable explicitly. `@next/env` never overwrites a
  variable already present in `process.env` (even an empty string), so `.env.local` values can't leak in:
  `DATABASE_URL` → local Postgres, `NEXTAUTH_URL=http://localhost:3100`, `NEXTAUTH_SECRET` fixed test value,
  `RESEND_API_KEY` dummy, `RESEND_BASE_URL` → fake server, `UPSTASH_REDIS_REST_URL=''` and
  `UPSTASH_REDIS_REST_TOKEN=''` (rate limiting off, as the code already does without Redis),
  Cloudinary / Google / Facebook dummies.
- **Env leak guard:** variables not set explicitly would still be loaded from `.env` / `.env.local`. Before
  the server starts, a check compares the keys in those files with the explicit e2e list and fails the run
  on any key missing from it, so a forgotten or newly added variable breaks the run instead of leaking.
  `NEXT_TELEMETRY_DISABLED=1` for the e2e build and server.
- **DB guard:** global setup refuses to run unless `DATABASE_URL` points at `localhost` / `127.0.0.1`,
  then runs `prisma migrate deploy`. Same check that `RESEND_BASE_URL` points at the local fake server.
- **Network:** everything binds to `127.0.0.1` only: `next start -H 127.0.0.1`, the fake Resend server,
  and the Postgres container port (`127.0.0.1:<port>:5432`), so nothing is reachable from the local network.
- **CI artifacts:** the repo is public, so uploaded reports / traces are downloadable by any signed-in
  GitHub user. They hold only test data (fake `@example.test` emails, test passwords, cookies signed with
  the test secret); the job uses no GitHub Secrets. Retention 7 days.
- **DB:** CI — `postgres:17` service, same as the `migrations` job. Locally — the same image in Docker
  (Docker is installed), on a non-default port so it doesn't clash with any local Postgres.
  Each test signs up its own unique email (`e2e-<uuid>@example.test`), so no cleanup between tests;
  the local DB can be dropped with the container.
- **Fake Resend:** answers `POST /emails` like Resend (`{ id }`), keeps sent emails in memory, exposes them
  to tests by recipient. Runs as a second Playwright `webServer` entry.
- **Locale:** `pl` (default) for every scenario.
- **Browser:** Chromium only.
- **CI:** new `e2e` job in `.github/workflows/ci.yml`, parallel to the others: Postgres service, `npm ci`,
  `prisma generate`, `npx playwright install --with-deps chromium`, run tests; upload the HTML report /
  traces as an artifact on failure.
- **Vitest:** `e2e/**` added to the vitest `exclude`, otherwise vitest picks up `*.spec.ts`.
- **Versions:** `@playwright/test` pinned exactly, npm only.

## Smoke set

1. **Sign up → verify → sign in → profile.** Sign up on `/pl/signup` → lands on `/pl/verify-email?sent=true`
   → fake Resend has one email to that address with a `/api/auth/verify?token=…` link on `localhost:3100`
   → open it → `/pl/login?verified=true` → sign in → `/pl/catalog` → `/pl/profile` opens.
2. **Sign in before verifying** shows the «verify your email» message with the resend link (regression #7).
3. **Protected page while signed out:** `/pl/profile` redirects to `/pl/login?callbackUrl=…`. Returning to
   `callbackUrl` after a password sign-in is not asserted while #57 is open.
4. **Sign out:** after sign-out, `/pl/profile` redirects to login again.

## Left to the builder

- File layout under `e2e/` (config at the repo root, fake server, fixtures/helpers, specs).
- npm scripts (`test:e2e`, a script to start the local Postgres container), `.gitignore` for
  `test-results/` and `playwright-report/`.
- Exact selectors (roles / labels / visible text from `pl.json`), timeouts, retries in CI (at most 1).
- Whether CI caches the Playwright browser download.
- A short "how to run e2e locally" note in `README.md`.
