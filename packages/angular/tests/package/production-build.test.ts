// @vitest-environment node
// The Angular CLI defines `ngDevMode: false` in production: the dev warnings and their text must go.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const require_ = createRequire(import.meta.url);
// esbuild is ng-packagr's own dependency (not ours): resolve it through ng-packagr.
interface Esbuild {
  build(options: Record<string, unknown>): Promise<{ outputFiles: { text: string }[] }>;
}
const esbuild = createRequire(require_.resolve('ng-packagr'))('esbuild') as Esbuild;

async function bundle(name: string, devMode: boolean): Promise<string> {
  const out = await esbuild.build({
    entryPoints: [fileURLToPath(new URL(`../../dist/fesm2022/${name}.mjs`, import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    format: 'esm',
    platform: 'browser',
    external: ['@angular/*', '@fluxgantt/*'],
    define: { ngDevMode: String(devMode) },
  });
  return out.outputFiles[0]!.text;
}

describe('dev warnings in a production build', () => {
  it.each(['fluxgantt-angular', 'fluxgantt-angular-grid', 'fluxgantt-angular-grid-editing'])(
    '%s: kept in development, absent in production',
    async (name) => {
      expect(await bundle(name, true)).toContain('console.warn');
      expect(await bundle(name, false)).not.toContain('console.warn');
    },
  );
});
