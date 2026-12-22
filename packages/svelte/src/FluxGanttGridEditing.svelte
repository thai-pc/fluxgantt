<!-- `<FluxGanttGridEditing>`: `<FluxGanttGrid>` with inline cell editing: adds `gridEditing` and `onCellEditRequested`. `@beta`. -->
<script lang="ts">
  import {
    createFluxGanttGridEditing,
    type FluxGanttGridEditingProps,
    type FluxGanttGridEditingRef,
  } from './grid-editing-plugin.svelte.js';
  import GanttRoot from './GanttRoot.svelte';

  let props: FluxGanttGridEditingProps = $props();
  // The live `$props()` object is passed on purpose: config is read at creation, callbacks at event time.
  // svelte-ignore state_referenced_locally
  const gantt = createFluxGanttGridEditing(props);

  export const instance: FluxGanttGridEditingRef = gantt.instance;
</script>

<GanttRoot attach={gantt.attach} {props} />
