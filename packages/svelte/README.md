# @fluxgantt/svelte

The Svelte 5 wrapper for [FluxGantt](https://github.com/thai-pc/fluxgantt), a TypeScript-first,
MIT-licensed Gantt chart library. Provides a `<FluxGantt>` component and a `createFluxGantt`
attachment over the headless [`@fluxgantt/core`](https://www.npmjs.com/package/@fluxgantt/core)
engine.

> Not published to npm yet.

- **Docs:** https://fluxgantt.thai-pc.com/docs/frameworks/svelte
- **Repository:** https://github.com/thai-pc/fluxgantt

## Install

```bash
pnpm add @fluxgantt/svelte @fluxgantt/core
```

Peer dependency: `svelte` `^5.29.0`. The package is ESM only and ships `.svelte` files, so it needs a
Svelte-aware bundler (Vite, SvelteKit) and, for TypeScript, `"moduleResolution": "bundler"`.

Runtimes without native `Temporal` (Node 22/24, older browsers) also need `@js-temporal/polyfill`
assigned to `globalThis.Temporal`.

## Usage

```svelte
<script lang="ts">
  import { FluxGantt, type TaskInput, type DependencyInput } from '@fluxgantt/svelte';
  import { toTaskId } from '@fluxgantt/core';

  const tasks: TaskInput[] = [
    { id: toTaskId('design'), name: 'Design', start: '2026-08-03', end: '2026-08-05', progress: 1, type: 'task' },
    { id: toTaskId('build'), name: 'Build', start: '2026-08-05', end: '2026-08-10', progress: 0.6, type: 'task' },
  ];
  const dependencies: DependencyInput[] = [
    { from: toTaskId('design'), to: toTaskId('build'), type: 'FS' },
  ];

  let chart: ReturnType<typeof FluxGantt>;
</script>

<button onclick={() => chart.instance.zoomTo('week')}>Week</button>
<FluxGantt
  bind:this={chart}
  {tasks}
  {dependencies}
  style="height: 420px"
  onTaskMoved={(task, prevStart) => console.log(task.name, prevStart)}
/>
```

## Uncontrolled data

Every `GanttConfig` prop (`tasks`, `dependencies`, `calendar`, `viewMode`, `density`, `locale`,
`ariaLabel`, `messages`, `canvasViewportHeight`, `readOnly`, `enableDependencyDrag`,
`enableCriticalPath`, `schedulingMode`, `historyLimit`, `initialCollapsed`, `rollup`, `rtl`) is **read once**, when the
instance is created. The instance is the source of truth afterwards: mutate through
`chart.instance`. To apply a new value, remount with `{#key value}`.

`theme` and the callbacks are reactive. `theme` defaults to `'light'` (not core's `'auto'`); pass
`theme="auto"` to follow the OS.

Callbacks: `onTaskAdded`, `onTaskUpdated`, `onTaskMoved`, `onTaskResized`, `onTaskProgressed`,
`onTaskRemoved`, `onDependencyAdded`, `onDependencyRemoved`, `onCriticalPathComputed`,
`onTaskActivated`, `onTaskContextRequested`, `onTaskChange`.

Any other attribute (`class`, `style` as a string, `id`, DOM event handlers) goes to the root
`<div class="fg-gantt">`.

## Without the component

```svelte
<script lang="ts">
  import { createFluxGantt } from '@fluxgantt/svelte';

  // `config` is read once, except `theme` and the callbacks, which are read from this object live.
  const gantt = createFluxGantt({ tasks: [] });
</script>

<div {@attach gantt.attach}></div>
```

For a reactive `theme` here, pass a getter: `createFluxGantt({ get theme() { return theme; } })`.
Detaching unmounts the chart but does not destroy the instance.

## SvelteKit

The components render an empty `<div>` on the server and mount in the browser. The instance is
still created on the server, so server rendering with tasks on Node needs the Temporal polyfill.

## Grid columns (beta)

`@fluxgantt/svelte/grid` exports `FluxGanttGrid` and `createFluxGanttGrid`: the chart with the pinned
grid columns of `@fluxgantt/core/grid`. `@fluxgantt/svelte/grid-editing` exports
`FluxGanttGridEditing` and `createFluxGanttGridEditing`, which add inline cell editing. A chart that
imports neither ships no grid code.

```svelte
<script lang="ts">
  import { FluxGanttGridEditing, type GridColumnInput } from '@fluxgantt/svelte/grid-editing';

  // Define column functions once: a new function identity re-applies the columns and warns.
  const columns: GridColumnInput[] = [
    { id: 'name' },
    { id: 'start' },
    { id: 'owner', header: 'Owner', value: (task) => String(task.meta?.['owner'] ?? '') },
  ];
</script>

<!-- In onCellEditRequested, e.preventDefault() opens YOUR editor instead of the built-in one. -->
<FluxGanttGridEditing
  tasks={[]}
  gridColumns={columns}
  onColumnResized={({ widths }) => localStorage.setItem('gantt-widths', JSON.stringify(widths))}
/>
```

`gridColumns` changes are applied with `setGridColumns` (no remount). A re-apply keeps the width the
user dragged for every column whose declared `width` did not change, and waits while a cell is being
edited. `chart.instance` also carries `getGridColumns`, `setGridColumns`, `resizeGridColumn`,
`exportGridCsv` and, with editing, `startCellEdit`, `cancelCellEdit`, `isEditingCell`. The core grid
is `@beta`, so these entries are too.

## License

MIT
