// @vitest-environment node
// Dev warnings must be dropped by a production build (bundlers replace `process.env.NODE_ENV`).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// esbuild is vite's own dependency (not ours): resolve it through vite.
const require_ = createRequire(import.meta.url);
interface Esbuild {
  build(options: Record<string, unknown>): Promise<{ outputFiles: { text: string }[] }>;
}
const esbuild = createRequire(require_.resolve('vite'))('esbuild') as Esbuild;

async function bundle(file: string, nodeEnv: string): Promise<string> {
  const out = await esbuild.build({
    entryPoints: [fileURLToPath(new URL(`../src/${file}`, import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    format: 'esm',
    platform: 'browser',
    external: ['svelte', '@fluxgantt/core', '@fluxgantt/core/*'],
    define: { 'process.env.NODE_ENV': JSON.stringify(nodeEnv) },
  });
  return out.outputFiles[0]!.text;
}

describe('dev warnings in a production build', () => {
  it.each([
    'create-flux-gantt.svelte.ts',
    'grid-plugin.svelte.ts',
    'grid-editing-plugin.svelte.ts',
  ])('%s: kept in development, absent in production', async (file) => {
    expect(await bundle(file, 'development')).toContain('console.warn');
    expect(await bundle(file, 'production')).not.toContain('console.warn');
  });
});
