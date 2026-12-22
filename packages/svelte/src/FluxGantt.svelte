<!--
  `<FluxGantt>`. Props are `GanttConfig`, the event callbacks and any `<div>` attribute.
  Everything except `theme` and the callbacks is read once; remount with `{#key}` to change it.
  `bind:this` gives `ref.instance`, the full `GanttInstance`.
-->
<script lang="ts">
  import { createFluxGantt } from './create-flux-gantt.svelte.js';
  import GanttRoot from './GanttRoot.svelte';
  import type { FluxGanttProps, FluxGanttRef } from './types.js';

  let props: FluxGanttProps = $props();
  // The live `$props()` object is passed on purpose: config is read at creation, callbacks at event time.
  // svelte-ignore state_referenced_locally
  const gantt = createFluxGantt(props);

  export const instance: FluxGanttRef = gantt.instance;
</script>

<GanttRoot attach={gantt.attach} {props} />
