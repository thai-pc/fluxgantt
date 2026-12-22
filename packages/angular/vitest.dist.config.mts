// Runs the BUILT Angular Package Format output (partial Ivy, linked at runtime). Needs `build`.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { angularJit } from './tests/angular-jit';

const fesm = (name: string): string =>
  fileURLToPath(new URL(`./dist/fesm2022/${name}.mjs`, import.meta.url));

export default defineConfig({
  plugins: [angularJit()],
  resolve: {
    alias: [
      {
        find: /^@fluxgantt\/angular\/grid-editing$/,
        replacement: fesm('fluxgantt-angular-grid-editing'),
      },
      { find: /^@fluxgantt\/angular\/grid$/, replacement: fesm('fluxgantt-angular-grid') },
      { find: /^@fluxgantt\/angular$/, replacement: fesm('fluxgantt-angular') },
    ],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup/angular.ts'],
    // JIT-compiling Angular is slow when turbo runs every package's tests at once.
    testTimeout: 30_000,
    include: ['tests/package/**/*.test.ts'],
  },
});
