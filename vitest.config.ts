import path from 'path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    globals: true,
    // Playwright specs run under `playwright test`; e2e helpers' own `*.test.ts` still run here.
    exclude: ['node_modules', '.worktrees/**', '.claude/worktrees/**', 'e2e/**/*.spec.ts'],
    env: {
      DATABASE_URL: 'postgresql://localhost/test',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Next resolves `server-only` from its own bundle; tests run outside it, so use its no-op build.
      'server-only': path.resolve(
        __dirname,
        'node_modules/next/dist/compiled/server-only/empty.js',
      ),
    },
  },
});
