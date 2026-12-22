// Compiles the Angular decorators and signal inputs/outputs for JIT, as the Angular CLI does for
// tests. Plain esbuild cannot: `input()` needs the compiler's transform to be visible in templates.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { angularJitApplicationTransform } from '@angular/compiler-cli';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function angularJit() {
  let program: ts.Program | undefined;
  const createProgram = (): ts.Program => {
    const parsed = ts.getParsedCommandLineOfConfigFile(
      resolve(root, 'tsconfig.json'),
      { noEmit: false, declaration: false, sourceMap: false, inlineSourceMap: true },
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
    )!;
    return ts.createProgram(parsed.fileNames, parsed.options);
  };
  return {
    name: 'angular-jit',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!id.startsWith(root) || !id.endsWith('.ts') || id.includes('node_modules')) return;
      program ??= createProgram();
      if (program.getSourceFile(id)?.text !== code) program = createProgram();
      const source = program.getSourceFile(id);
      if (!source) return;
      let output: string | undefined;
      program.emit(
        source,
        (name, text) => {
          if (name.endsWith('.js')) output = text;
        },
        undefined,
        false,
        { before: [angularJitApplicationTransform(program)] },
      );
      return output === undefined ? undefined : { code: output, map: null };
    },
  };
}
