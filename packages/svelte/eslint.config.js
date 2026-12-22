import config from '@fluxgantt/eslint-config';
import svelte from 'eslint-plugin-svelte';
import tseslint from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

const base = Array.isArray(config) ? config : [config];

export default [
  { ignores: ['.svelte-kit/**'] },
  ...base,
  ...svelte.configs.recommended,
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.svelte'], svelteConfig },
    },
    // `no-undef` does not understand TypeScript types; svelte-check covers it.
    rules: { 'no-undef': 'off' },
  },
];
