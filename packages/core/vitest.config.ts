import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node', // headless: core doesn't need a DOM
    setupFiles: ['./tests/setup/temporal.ts'],
    // Some property and anti-DoS tests take 5-15 s on a CI runner. vitest 2 let a slow
    // synchronous test pass the 5 s default; vitest 4 fails it.
    testTimeout: 30_000,
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
    },
  },
});
