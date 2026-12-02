// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { assertSafeE2eEnv, buildE2eEnv, readEnvFileKeys } from './env';

const dirs: string[] = [];

function dirWith(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-env-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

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

  it('pins the vars a developer shell could use to override the e2e values', () => {
    const env = buildE2eEnv({});
    // dotenv in prisma.config.ts would let .env win over DATABASE_URL with this set.
    expect(env.DOTENV_CONFIG_OVERRIDE).toBe('');
    // next-auth prefers AUTH_* over NEXTAUTH_*.
    expect(env.AUTH_SECRET).toBe(env.NEXTAUTH_SECRET);
    expect(env.AUTH_URL).toBe('http://127.0.0.1:3100');
  });

  it('sets every key from .env.example', () => {
    const example = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8');
    const keys = readEnvFileKeys(dirWith({ '.env.example': example }));
    expect(keys.length).toBeGreaterThan(0);
    const env = buildE2eEnv({});
    for (const key of keys) expect(env).toHaveProperty(key);
  });
});

describe('readEnvFileKeys', () => {
  it('finds keys in every env file, whatever the line syntax', () => {
    const dir = dirWith({
      '.env': '# comment\n\nexport A=1\nB =\n C= x\n',
      '.env.local': 'D=secret-value\n',
      '.env.production': 'E=1\n',
      '.env.production.local': 'F=1\n',
      '.env.example': 'G=\n',
    });
    expect(readEnvFileKeys(dir).sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  });

  it('finds keys in the forms Next’s dotenv also loads', () => {
    const dir = dirWith({ '.env.local': 'COLON_KEY: secret\nDOT.KEY=1\nDASH-KEY=1\n9DIGIT=1\n' });
    expect(readEnvFileKeys(dir).sort()).toEqual(['9DIGIT', 'COLON_KEY', 'DASH-KEY', 'DOT.KEY']);
  });

  it('reads every .env* file, including mode-specific ones like .env.test.local', () => {
    const dir = dirWith({
      '.env.test': 'A=1\n',
      '.env.test.local': 'B=1\n',
      '.env.development': 'C=1\n',
      'not-env': 'D=1\n',
    });
    expect(readEnvFileKeys(dir).sort()).toEqual(['A', 'B', 'C']);
  });

  it('follows a symlinked .env.local, as Next does (e.g. in a git worktree)', () => {
    const target = dirWith({ 'real.env': 'LINKED_SECRET=x\n' });
    const dir = dirWith({});
    fs.symlinkSync(path.join(target, 'real.env'), path.join(dir, '.env.local'));
    expect(readEnvFileKeys(dir)).toEqual(['LINKED_SECRET']);
  });

  it('returns each key once', () => {
    const dir = dirWith({ '.env': 'A=1\n', '.env.local': 'A=2\n' });
    expect(readEnvFileKeys(dir)).toEqual(['A']);
  });

  it('returns [] when no env files exist', () => {
    expect(readEnvFileKeys(dirWith({}))).toEqual([]);
  });
});

describe('assertSafeE2eEnv', () => {
  it('passes when every file key is set by the e2e env', () => {
    const dir = dirWith({
      '.env.local': 'DATABASE_URL=x\nUPSTASH_REDIS_REST_URL=y\nRESEND_API_KEY=z\n',
    });
    expect(() => assertSafeE2eEnv(dir, buildE2eEnv({}))).not.toThrow();
  });

  it('fails on a file key the env does not set, naming the key but not its value', () => {
    const dir = dirWith({ '.env.local': 'NEW_SECRET=super-secret-value\n' });
    expect(() => assertSafeE2eEnv(dir, buildE2eEnv({}))).toThrow(/NEW_SECRET/);
    expect(() => assertSafeE2eEnv(dir, buildE2eEnv({}))).not.toThrow(/super-secret-value/);
  });

  it.each([
    'postgresql://u:p@ep-restless-bar.neon.tech/db',
    'postgresql://u:p@localhost.neon.tech/db',
    'postgresql://u:p@127.0.0.1.example.com/db',
    // pg-connection-string lets these query params replace the URL host.
    'postgresql://u:p@localhost:5433/db?host=ep-restless-bar.neon.tech',
    'postgresql://u:p@localhost:5433/db?sslmode=require&hostaddr=10.0.0.5',
  ])('refuses non-loopback DATABASE_URL %s', (url) => {
    expect(() => assertSafeE2eEnv(dirWith({}), buildE2eEnv({ E2E_DATABASE_URL: url }))).toThrow(
      /DATABASE_URL/,
    );
  });

  it.each([
    'postgresql://u:p@localhost:5433/db',
    'postgresql://u:p@127.0.0.1:5433/db',
    'postgresql://u:p@[::1]:5433/db',
  ])('accepts loopback DATABASE_URL %s', (url) => {
    expect(() =>
      assertSafeE2eEnv(dirWith({}), buildE2eEnv({ E2E_DATABASE_URL: url })),
    ).not.toThrow();
  });

  it('refuses a non-loopback RESEND_BASE_URL', () => {
    const env = { ...buildE2eEnv({}), RESEND_BASE_URL: 'https://api.resend.com' };
    expect(() => assertSafeE2eEnv(dirWith({}), env)).toThrow(/RESEND_BASE_URL/);
  });
});
