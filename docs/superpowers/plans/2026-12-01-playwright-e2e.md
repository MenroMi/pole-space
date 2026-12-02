# Playwright e2e (auth smoke set) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Install Playwright and run a 4-scenario auth smoke set locally and on every PR, isolated from every real service and secret.

**Architecture:** Playwright starts two servers bound to `127.0.0.1`: a fake Resend API (captures emails in memory) and the app (`prisma migrate deploy` → `next build` → `next start`) with an explicit env that points at a local Postgres and the fake Resend. A guard in `playwright.config.ts` refuses to run if any key from the env files is not overridden, or if the DB / email URLs aren't loopback.

**Tech Stack:** `@playwright/test` 1.65.2 (Chromium only), Next.js 16.4.5, next-auth 5.0.0-beta.32, Prisma 7.10.1, resend 6.12.0, Postgres 17 (Docker locally, service container in CI), Node 24, vitest 4.1.12 for the guard / fake-server unit tests.

**Spec:** `docs/superpowers/specs/2026-12-01-playwright-e2e-design.md`

## Global Constraints

- npm only; exact versions, no `^` / `~` (`"@playwright/test": "1.65.2"`).
- Nothing touches Neon, Resend, Upstash, Google, Facebook, Cloudinary or Nominatim. No GitHub Secrets in the e2e job.
- Everything binds to `127.0.0.1`: app `127.0.0.1:3100`, fake Resend `127.0.0.1:3101`, Postgres `127.0.0.1:5433`.
- Locale `pl` in every scenario; selectors by role / label / visible text from `src/i18n/messages/pl.json`, never CSS classes.
- Code comments: at most two sentences, say why. No nested ternaries.
- The user creates the branch and makes every commit. Each task ends with a checkpoint: short summary of the diff, then wait for the user's approval before the next task. Never commit or push.
- Before Task 1 the user creates a branch from `develop` (suggested name `test/playwright-e2e`).

## Review Focus

1. A key in `.env` / `.env.local` / `.env.example` that the e2e env doesn't set (e.g. someone adds `AUTH_SECRET`) → the run fails before any server starts, and the error names the key but never its value. Pinned in Task 1.
2. `E2E_DATABASE_URL` pointing anywhere but loopback, including look-alikes (`localhost.neon.tech`, `127.0.0.1.example.com`) → refuse. Pinned in Task 1.
3. Env-file syntax the parser must not miss: `export KEY=…`, `KEY=` (empty), comments, blank lines, spaces around `=` → every key found. Pinned in Task 1.
4. The Resend SDK may send `to` as a string or an array, in any letter case → the fake mailbox still finds the email by recipient. Pinned in Task 2.
5. The verification link in the email points at the wrong host or has no token (wrong `NEXTAUTH_URL`) → scenario 1 fails. Pinned in Task 4.

---

### Task 1: E2E env and safety guard

**Files:**

- Create: `e2e/support/env.ts`
- Test: `e2e/support/env.test.ts`
- Modify: `vitest.config.ts` (exclude `e2e/**/*.spec.ts`, so vitest runs `e2e/**/*.test.ts` but never the Playwright specs)

**Interfaces:**

- Produces (all exported from `e2e/support/env.ts`):
  - `E2E_BASE_URL = 'http://127.0.0.1:3100'`, `FAKE_RESEND_PORT = 3101`, `FAKE_RESEND_URL = 'http://127.0.0.1:3101'`
  - `buildE2eEnv(processEnv: NodeJS.ProcessEnv): Record<string, string>`
  - `readEnvFileKeys(dir: string): string[]`
  - `assertSafeE2eEnv(dir: string, env: Record<string, string>): void` (throws `Error`)

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node` at the top; temp dirs via `fs.mkdtempSync(os.tmpdir())`)

```ts
describe('buildE2eEnv', () => {
  it('uses the local default DB and lets E2E_DATABASE_URL override it', () => {
    expect(buildE2eEnv({}).DATABASE_URL).toBe('postgresql://e2e:e2e@127.0.0.1:5433/e2e');
    expect(
      buildE2eEnv({ E2E_DATABASE_URL: 'postgresql://a:b@localhost:5432/x' }).DATABASE_URL,
    ).toBe('postgresql://a:b@localhost:5432/x');
  });
  it('turns off rate limiting and points email at the fake server', () => {
    const env = buildE2eEnv({});
    expect(env.UPSTASH_REDIS_REST_URL).toBe('');
    expect(env.UPSTASH_REDIS_REST_TOKEN).toBe('');
    expect(env.RESEND_BASE_URL).toBe('http://127.0.0.1:3101');
    expect(env.NEXTAUTH_URL).toBe('http://127.0.0.1:3100');
    expect(env.AUTH_TRUST_HOST).toBe('true');
    expect(env.NEXT_TELEMETRY_DISABLED).toBe('1');
  });
  it('sets every key from .env.example', () => {
    const keys = readEnvFileKeys(process.cwd()); // repo root has .env.example
    for (const key of keys) expect(buildE2eEnv({})).toHaveProperty(key);
  });
});

describe('readEnvFileKeys', () => {
  it('finds keys in .env, .env.local, .env.production(.local), .env.example, any syntax', () => {
    // dir with .env: "# c\n\nexport A=1\nB =\n C= x"  and .env.local: "D=secret-value"
    expect(readEnvFileKeys(dir).sort()).toEqual(['A', 'B', 'C', 'D']);
  });
  it('returns [] when no env files exist', () => {
    expect(readEnvFileKeys(emptyDir)).toEqual([]);
  });
});

describe('assertSafeE2eEnv', () => {
  it('passes for the real e2e env', () => {
    expect(() => assertSafeE2eEnv(dirWithKnownKeys, buildE2eEnv({}))).not.toThrow();
  });
  it('fails on a file key the env does not set, naming the key but not its value', () => {
    // .env.local: "NEW_SECRET=super-secret-value"
    expect(() => assertSafeE2eEnv(dir, buildE2eEnv({}))).toThrow(/NEW_SECRET/);
    expect(() => assertSafeE2eEnv(dir, buildE2eEnv({}))).not.toThrow(/super-secret-value/);
  });
  it.each([
    'postgresql://u:p@ep-restless-bar.neon.tech/db',
    'postgresql://u:p@localhost.neon.tech/db',
    'postgresql://u:p@127.0.0.1.example.com/db',
  ])('refuses non-loopback DATABASE_URL %s', (url) => {
    expect(() => assertSafeE2eEnv(emptyDir, buildE2eEnv({ E2E_DATABASE_URL: url }))).toThrow(
      /DATABASE_URL/,
    );
  });
  it('accepts localhost, 127.0.0.1 and [::1]', () => {
    /* three urls, not.toThrow */
  });
  it('refuses a non-loopback RESEND_BASE_URL', () => {
    expect(() =>
      assertSafeE2eEnv(emptyDir, { ...buildE2eEnv({}), RESEND_BASE_URL: 'https://api.resend.com' }),
    ).toThrow(/RESEND_BASE_URL/);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run e2e/support/env.test.ts`
Expected: FAIL, cannot resolve `./env`.

- [ ] **Step 3: Implement `e2e/support/env.ts`**

`buildE2eEnv` returns exactly these values (DB from `processEnv.E2E_DATABASE_URL ?? default`):

| Key                                                                                                                                                                | Value                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                                                                                     | `postgresql://e2e:e2e@127.0.0.1:5433/e2e`                                     |
| `NEXTAUTH_URL`                                                                                                                                                     | `http://127.0.0.1:3100`                                                       |
| `NEXTAUTH_SECRET`                                                                                                                                                  | `e2e-only-secret-not-used-anywhere-else-0000`                                 |
| `AUTH_TRUST_HOST`                                                                                                                                                  | `true` (Auth.js rejects the host under `next start` outside Vercel otherwise) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `e2e-dummy`                                                                   |
| `NEXT_PUBLIC_FACEBOOK_ENABLED`                                                                                                                                     | `false`                                                                       |
| `RESEND_API_KEY`                                                                                                                                                   | `re_e2e_dummy`                                                                |
| `RESEND_FROM`                                                                                                                                                      | `e2e@example.test`                                                            |
| `RESEND_BASE_URL`                                                                                                                                                  | `FAKE_RESEND_URL`                                                             |
| `NOMINATIM_USER_AGENT`                                                                                                                                             | `pole-space-e2e`                                                              |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                                                                                                               | `''`                                                                          |
| `RATELIMIT_FALLBACK_IP`                                                                                                                                            | `127.0.0.1`                                                                   |
| `SEED_USER_EMAIL`, `SEED_CONFIRM_HOST`, `PROD_DATABASE_URL`                                                                                                        | `''`                                                                          |
| `NEXT_TELEMETRY_DISABLED`                                                                                                                                          | `1`                                                                           |

`readEnvFileKeys` reads `.env`, `.env.local`, `.env.production`, `.env.production.local`, `.env.example` (skip missing) and matches each line with `/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/`; returns unique keys. `assertSafeE2eEnv` throws one `Error` listing every unlisted key (names only), then checks `new URL(url).hostname` of `DATABASE_URL` and `RESEND_BASE_URL` is exactly one of `localhost`, `127.0.0.1`, `[::1]`. Top-of-file comment: why — `@next/env` never overwrites a variable already set, even to `''`, so only unlisted keys can leak.

- [ ] **Step 4: Add `'e2e/**/\*.spec.ts'`to`exclude`in`vitest.config.ts`, run the tests\*\*

Run: `npx vitest run e2e/support/env.test.ts && npm run test:run`
Expected: env tests PASS; full suite still green (825 + new).

- [ ] **Step 5: Checkpoint** — summarise the diff to the user, wait for approval; the user commits.

---

### Task 2: Fake Resend server

**Files:**

- Create: `e2e/fake-resend/server.ts`, `e2e/fake-resend/main.ts`
- Test: `e2e/fake-resend/server.test.ts`

**Interfaces:**

- Consumes: `FAKE_RESEND_PORT` from Task 1.
- Produces:
  - `type CapturedEmail = { to: string[]; from: string; subject: string; html: string }`
  - `createFakeResend(): http.Server` (not listening)
  - HTTP: `POST /emails` → `200 {"id":"<uuid>"}` and stores the email; `GET /emails?to=<address>` → `200 CapturedEmail[]` (case-insensitive match on any recipient, oldest first); `GET /health` → `200`; anything else → `404`.
  - `main.ts`: `createFakeResend().listen(FAKE_RESEND_PORT, '127.0.0.1')`. Runs with plain `node e2e/fake-resend/main.ts` (Node 24 strips types; import with the `.ts` extension — `allowImportingTsExtensions` is already on).

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node`; listen on port `0`, read the port from `server.address()`, close in `afterEach`)

```ts
it('accepts a Resend-style send and returns an id', async () => {
  const res = await fetch(`${base}/emails`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      from: 'a@x.test',
      to: 'Ewa@Example.test',
      subject: 's',
      html: '<a href="h">x</a>',
    }),
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ id: expect.any(String) });
});
it('finds an email by recipient whether `to` was a string or an array, ignoring case', async () => {
  // POST to: 'Ewa@Example.test', then POST to: ['other@x.test', 'ewa@example.test']
  const list = await (
    await fetch(`${base}/emails?to=${encodeURIComponent('ewa@example.test')}`)
  ).json();
  expect(list).toHaveLength(2);
  expect(list[0].to).toEqual(['Ewa@Example.test']);
});
it('returns [] for an unknown recipient', async () => {
  /* GET ?to=nobody@x.test → [] */
});
it('answers /health with 200 and unknown routes with 404', async () => {
  /* ... */
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run e2e/fake-resend/server.test.ts`
Expected: FAIL, cannot resolve `./server`.

- [ ] **Step 3: Implement `server.ts` and `main.ts`** with `node:http` and an in-memory array; no dependencies.

- [ ] **Step 4: Run tests and a manual smoke**

Run: `npx vitest run e2e/fake-resend/server.test.ts`
Expected: PASS.
Run: `node e2e/fake-resend/main.ts & sleep 1; curl -s http://127.0.0.1:3101/health -o /dev/null -w '%{http_code}\n'; kill %1`
Expected: `200`.

- [ ] **Step 5: Checkpoint** — summary, wait for approval; the user commits.

---

### Task 3: Playwright install, config, local DB, first scenario

**Files:**

- Modify: `package.json` (devDependency + scripts), `package-lock.json`, `.gitignore`, `eslint.config.mjs` (`globalIgnores`: `playwright-report/**`, `test-results/**`)
- Create: `playwright.config.ts`, `e2e/docker-compose.yml`, `e2e/auth.spec.ts`

**Interfaces:**

- Consumes: `buildE2eEnv`, `assertSafeE2eEnv`, `E2E_BASE_URL`, `FAKE_RESEND_URL` (Task 1); `e2e/fake-resend/main.ts` (Task 2).
- Produces: npm scripts `test:e2e` = `playwright test`, `e2e:db` = `docker compose -f e2e/docker-compose.yml up -d --wait`, `e2e:db:down` = `docker compose -f e2e/docker-compose.yml down`.

- [ ] **Step 1: Install**

Run: `npm install --save-dev --save-exact @playwright/test@1.65.2 && npx playwright install chromium`
Expected: `package.json` has `"@playwright/test": "1.65.2"` (no caret); `npm audit --audit-level=high` clean.

- [ ] **Step 2: Local DB** — `e2e/docker-compose.yml`: one service `postgres`, image `postgres:17`, `POSTGRES_USER/PASSWORD/DB` = `e2e`, ports `"127.0.0.1:5433:5432"`, `tmpfs: /var/lib/postgresql/data` (fresh DB each start), healthcheck `pg_isready -U e2e -d e2e`. `.gitignore` gets `/test-results/`, `/playwright-report/`, `/blob-report/`, `/playwright/.cache/`.

Run: `npm run e2e:db && docker compose -f e2e/docker-compose.yml ps`
Expected: `postgres` is `healthy`, port shown as `127.0.0.1:5433->5432/tcp`.

- [ ] **Step 3: `playwright.config.ts`**

- First lines: `const env = buildE2eEnv(process.env); assertSafeE2eEnv(process.cwd(), env);` — runs before any server starts.
- `testDir: './e2e'`, `testMatch: '**/*.spec.ts'`, `fullyParallel: true`, `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 1 : 0`.
- `reporter`: CI `[['github'], ['html', { open: 'never' }]]`, local `[['list'], ['html', { open: 'never' }]]`.
- `use: { baseURL: E2E_BASE_URL, locale: 'pl-PL', trace: 'retain-on-failure', screenshot: 'only-on-failure' }`; no `geolocation` permission (signup then never calls `/api/geocode`).
- `projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]`.
- `webServer` (array, both `reuseExistingServer: false` so a foreign server on the port fails the run instead of being reused):
  1. `{ command: 'node e2e/fake-resend/main.ts', url: \`${FAKE_RESEND_URL}/health\` }`
  2. `{ command: 'npx prisma migrate deploy && npx next build && npx next start -H 127.0.0.1 -p 3100', url: E2E_BASE_URL, env, timeout: 300_000, stdout: 'pipe' }`

- [ ] **Step 4: First scenario in `e2e/auth.spec.ts`**

```ts
test('signed-out visit to the profile redirects to login with callbackUrl', async ({ page }) => {
  await page.goto('/pl/profile');
  await expect(page).toHaveURL(/\/pl\/login\?callbackUrl=%2Fpl%2Fprofile$/);
  await expect(page.getByRole('heading', { name: 'witaj ponownie.' })).toBeVisible();
});
```

- [ ] **Step 5: Run it**

Run: `npm run test:e2e`
Expected: build + start succeed, `1 passed`. Then check the guard by hand: add `TMP_CHECK=1` to `.env.local`, run again → fails immediately with a message naming `TMP_CHECK`; remove the line.

- [ ] **Step 6: Lint, types, unit tests**

Run: `npm run lint && npm run typecheck && npm run test:run && npm run format:check`
Expected: all clean.

- [ ] **Step 7: Checkpoint** — summary, wait for approval; the user commits.

---

### Task 4: Auth smoke scenarios

**Files:**

- Create: `e2e/support/users.ts`, `e2e/support/mailbox.ts`
- Modify: `e2e/auth.spec.ts`

**Interfaces:**

- Consumes: `CapturedEmail` (Task 2), `FAKE_RESEND_URL`, `E2E_BASE_URL` (Task 1).
- Produces:
  - `type TestUser = { firstName: string; lastName: string; email: string; password: string }`
  - `newTestUser(): TestUser` — `email: e2e-${randomUUID()}@example.test`, `password: 'E2e-Passw0rd!'` (meets the upper / lower / digit / special rule), `firstName: 'Ewa'`, `lastName: 'Testowa'`
  - `signUp(page: Page, user: TestUser): Promise<void>` — `/pl/signup`, fills by label `imię`, `nazwisko`, `adres e-mail`, `hasło` (`exact: true`, the show-password button is labelled «Pokaż hasło»), clicks button `zarejestruj się`, waits for `/pl/verify-email?sent=true`
  - `logIn(page: Page, user: TestUser): Promise<void>` — `/pl/login`, labels `adres e-mail` / `hasło` (exact), button `zaloguj się` (exact)
  - `waitForEmail(request: APIRequestContext, to: string): Promise<CapturedEmail>` — polls `GET ${FAKE_RESEND_URL}/emails?to=…` with `expect.poll` up to 10 s, returns the newest
  - `verifyLinkFrom(email: CapturedEmail): string` — the `href` that starts with `${E2E_BASE_URL}/api/auth/verify?token=`; throws if none

- [ ] **Step 1: Write the scenarios**

```ts
test('sign up, verify by email, sign in, open the profile', async ({ page, request }) => {
  const user = newTestUser();
  await signUp(page, user);
  await expect(page.getByRole('heading', { name: 'sprawdź swoją skrzynkę.' })).toBeVisible();

  const email = await waitForEmail(request, user.email);
  expect(email.to).toEqual([user.email]);
  expect(email.subject).toBe('Zweryfikuj swój e-mail — Pole Space');
  const link = verifyLinkFrom(email);
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:3100\/api\/auth\/verify\?token=[0-9a-f-]{36}$/);

  await page.goto(link);
  await expect(page).toHaveURL(/\/pl\/login\?verified=true$/);
  await expect(page.getByText('Email zweryfikowany — zaloguj się.')).toBeVisible();

  await logIn(page, user);
  await expect(page).toHaveURL(/\/pl\/catalog/);
  await page.goto('/pl/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Ewa Testowa' })).toBeVisible();
});

test('sign-in before verifying shows the verify message with a resend link', async ({ page }) => {
  const user = newTestUser();
  await signUp(page, user);
  await logIn(page, user);
  await expect(page.getByRole('alert')).toContainText('Najpierw zweryfikuj swój adres e-mail.');
  await expect(
    page.getByRole('link', { name: 'wyślij email weryfikacyjny ponownie' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/pl\/login/);
});

test('after sign-out the profile redirects to login again', async ({ page, request }) => {
  // newTestUser → signUp → waitForEmail → page.goto(verifyLinkFrom(...)) → logIn
  await page.getByRole('button', { name: 'Menu konta' }).click();
  await page.getByRole('menuitem', { name: 'Wyloguj się' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Wyloguj się' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/pl/catalog'));
  await page.goto('/pl/profile');
  await expect(page).toHaveURL(/\/pl\/login\?callbackUrl=%2Fpl%2Fprofile$/);
});
```

The «returns to `callbackUrl` after password sign-in» check stays out while todo #57 is open.

- [ ] **Step 2: Run against a fresh DB**

Run: `npm run e2e:db:down && npm run e2e:db && npm run test:e2e`
Expected: `4 passed`. If a selector doesn't match, fix the selector, not the app; if the app's behaviour differs from the spec, stop and report.

- [ ] **Step 3: Run twice more to check for flakiness**

Run: `npx playwright test --repeat-each=3`
Expected: `12 passed`, no retries.

- [ ] **Step 4: Lint, types, format** — `npm run lint && npm run typecheck && npm run format:check`, all clean.

- [ ] **Step 5: Checkpoint** — summary, wait for approval; the user commits.

---

### Task 5: CI job and docs

**Files:**

- Modify: `.github/workflows/ci.yml`, `README.md` (`## Scripts` + a short «E2E tests» subsection), `docs/todos.md` (mark «E2e / browser tests (Playwright)» and the Mobile Design «Pending» Playwright line as resolved for the auth smoke set)

**Interfaces:**

- Consumes: `npm run test:e2e`, `e2e/docker-compose.yml` credentials (`e2e` / `e2e` / `e2e`, port 5433).

- [ ] **Step 1: Add the `e2e` job** to `ci.yml`, parallel to the others, same `checkout@v7` / `setup-node@v7` (`node-version-file: .nvmrc`, `cache: npm`) as the existing jobs:
  - `timeout-minutes: 20`
  - `services.postgres`: `postgres:17`, `POSTGRES_USER/PASSWORD/DB: e2e`, `ports: ['5433:5432']`, same health options as `migrations`
  - steps: `npm ci` (`HUSKY: '0'`) → `npx prisma generate` (`DATABASE_URL: postgresql://x:x@localhost/x`) → `npx playwright install --with-deps chromium` → `npm run test:e2e`
  - on `if: failure()`: `actions/upload-artifact@v7` with `name: playwright-report`, `path: playwright-report/` and `test-results/`, `retention-days: 7`
  - no `secrets.*` anywhere in the job

- [ ] **Step 2: Validate the workflow locally**

Run: `npx prettier --check .github/workflows/ci.yml`
Expected: clean (prettier also fails on invalid YAML). The real check is the PR run in Step 4.

- [ ] **Step 3: README** — under `## Scripts` add `test:e2e`, `e2e:db`, `e2e:db:down`; a short «E2E tests» note: Docker required, `npm run e2e:db` then `npm run test:e2e`, runs on `127.0.0.1:3100`, never uses `.env.local` values (the run fails if a key there isn't overridden — add new keys to `e2e/support/env.ts`).

- [ ] **Step 4: Checkpoint** — summary, wait for approval; the user commits and opens the PR. Confirm the `E2E` job is green on the PR run (`gh pr checks`).
