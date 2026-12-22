import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// Svelte 5 compiles the erasable TypeScript in the emitted `.svelte` files itself. Do not set
// `script: true`: preprocessing drops the `svelte-ignore` comments.
export default { preprocess: vitePreprocess() };
