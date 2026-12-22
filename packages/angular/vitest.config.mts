import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { angularJit } from './tests/angular-jit';

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [angularJit()],
  resolve: {
    alias: [
      {
        find: /^@fluxgantt\/angular\/grid-editing$/,
        replacement: at('./grid-editing/src/public-api.ts'),
      },
      { find: /^@fluxgantt\/angular\/grid$/, replacement: at('./grid/src/public-api.ts') },
      { find: /^@fluxgantt\/angular$/, replacement: at('./src/public-api.ts') },
    ],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup/angular.ts'],
    // JIT-compiling Angular is slow when turbo runs every package's tests at once.
    testTimeout: 30_000,
    include: ['tests/unit/**/*.test.ts'],
    coverage: { provider: 'v8', include: ['src/**', 'grid/src/**', 'grid-editing/src/**'] },
  },
});
