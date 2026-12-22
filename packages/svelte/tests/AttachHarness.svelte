<script lang="ts">
  import { createFluxGantt } from '../src/create-flux-gantt.svelte.js';
  import type { FluxGanttConfig, FluxGanttRef } from '../src/types.js';

  let {
    config,
    show = true,
    onready,
  }: { config: FluxGanttConfig; show?: boolean; onready: (g: FluxGanttRef) => void } = $props();

  // svelte-ignore state_referenced_locally
  const gantt = createFluxGantt(config);
  // svelte-ignore state_referenced_locally
  onready(gantt.instance);
</script>

{#if show}
  <div data-testid="host" {@attach gantt.attach}></div>
{/if}
