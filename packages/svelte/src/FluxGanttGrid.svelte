<!-- `<FluxGanttGrid>`: Adds `gridColumns`, `gridOptions` and `onColumnResized`. `@beta`. -->
<script lang="ts">
  import {
    createFluxGanttGrid,
    type FluxGanttGridProps,
    type FluxGanttGridRef,
  } from './grid-plugin.svelte.js';
  import GanttRoot from './GanttRoot.svelte';

  let props: FluxGanttGridProps = $props();
  // The live `$props()` object is passed on purpose: config is read at creation, callbacks at event time.
  // svelte-ignore state_referenced_locally
  const gantt = createFluxGanttGrid(props);

  export const instance: FluxGanttGridRef = gantt.instance;
</script>

<GanttRoot attach={gantt.attach} {props} />
