// `@next/env` never overwrites a variable that is already set, even to '', so the e2e server gets
// every key explicitly and only keys missing from this list could leak in from `.env.local`.
import fs from 'node:fs';
import path from 'node:path';

export const E2E_BASE_URL = 'http://127.0.0.1:3100';
export const FAKE_RESEND_PORT = 3101;
export const FAKE_RESEND_URL = `http://127.0.0.1:${FAKE_RESEND_PORT}`;

const DEFAULT_DATABASE_URL = 'postgresql://e2e:e2e@127.0.0.1:5433/e2e';
const DUMMY = 'e2e-dummy';

// Same key shape as the dotenv Next bundles, which also accepts `KEY: value`.
const KEY_LINE = /^\s*(?:export\s+)?([\w.-]+)(?:\s*=|:\s+)/;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// pg-connection-string lets these query params replace the host written in the URL.
const HOST_OVERRIDE_PARAMS = ['host', 'hostaddr'];
const E2E_SECRET = 'e2e-only-secret-not-used-anywhere-else-0000';

export function buildE2eEnv(
  processEnv: Record<string, string | undefined>,
): Record<string, string> {
  return {
    DATABASE_URL: processEnv.E2E_DATABASE_URL ?? DEFAULT_DATABASE_URL,
    NEXTAUTH_URL: E2E_BASE_URL,
    NEXTAUTH_SECRET: E2E_SECRET,
    // next-auth prefers AUTH_* over NEXTAUTH_*, so a value from the developer's shell would win.
    AUTH_URL: E2E_BASE_URL,
    AUTH_SECRET: E2E_SECRET,
    // With it set, dotenv in prisma.config.ts would let `.env` override DATABASE_URL for migrations.
    DOTENV_CONFIG_OVERRIDE: '',
    // Auth.js rejects the request host under `next start` outside Vercel unless told to trust it.
    AUTH_TRUST_HOST: 'true',
    GOOGLE_CLIENT_ID: DUMMY,
    GOOGLE_CLIENT_SECRET: DUMMY,
    FACEBOOK_CLIENT_ID: DUMMY,
    FACEBOOK_CLIENT_SECRET: DUMMY,
    NEXT_PUBLIC_FACEBOOK_ENABLED: 'false',
    CLOUDINARY_CLOUD_NAME: DUMMY,
    CLOUDINARY_API_KEY: DUMMY,
    CLOUDINARY_API_SECRET: DUMMY,
    RESEND_API_KEY: 're_e2e_dummy',
    RESEND_FROM: 'e2e@example.test',
    RESEND_BASE_URL: FAKE_RESEND_URL,
    NOMINATIM_USER_AGENT: 'pole-space-e2e',
    UPSTASH_REDIS_REST_URL: '',
    UPSTASH_REDIS_REST_TOKEN: '',
    RATELIMIT_FALLBACK_IP: '127.0.0.1',
    SEED_USER_EMAIL: '',
    SEED_CONFIRM_HOST: '',
    PROD_DATABASE_URL: '',
    NEXT_TELEMETRY_DISABLED: '1',
  };
}

export function readEnvFileKeys(dir: string): string[] {
  const keys = new Set<string>();
  // Every `.env*` file, because NODE_ENV from the shell decides which of them Next loads.
  // `statSync` follows symlinks like Next does; a worktree often links `.env.local`.
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.startsWith('.env') && fs.statSync(path.join(dir, name)).isFile());
  for (const file of files) {
    for (const line of fs.readFileSync(path.join(dir, file), 'utf8').split(/\r?\n/)) {
      const match = KEY_LINE.exec(line);
      if (match) keys.add(match[1]);
    }
  }
  return [...keys];
}

function assertLoopback(name: string, url: string): void {
  const parsed = new URL(url);
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`[e2e] ${name} must point at localhost, got host "${parsed.hostname}"`);
  }
  const override = HOST_OVERRIDE_PARAMS.find((param) => parsed.searchParams.has(param));
  if (override) {
    throw new Error(`[e2e] ${name} must not set "${override}" in its query: it replaces the host`);
  }
}

export function assertSafeE2eEnv(dir: string, env: Record<string, string>): void {
  const unlisted = readEnvFileKeys(dir).filter((key) => !(key in env));
  if (unlisted.length > 0) {
    throw new Error(
      `[e2e] These env keys would leak into the e2e server: ${unlisted.join(', ')}. ` +
        'Add them to buildE2eEnv in e2e/support/env.ts.',
    );
  }
  assertLoopback('DATABASE_URL', env.DATABASE_URL);
  assertLoopback('RESEND_BASE_URL', env.RESEND_BASE_URL);
}
