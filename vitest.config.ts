import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/*/src/**/*.test.ts', 'apps/web/src/**/*.test.ts'],
    // IndexedDB-backed tests share globals; keep each test file in its own worker.
    pool: 'forks',
  },
});
