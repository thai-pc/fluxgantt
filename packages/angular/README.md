# @fluxgantt/angular

The Angular wrapper for [FluxGantt](https://github.com/thai-pc/fluxgantt): standalone `<fg-gantt>`
components and `injectFluxGantt` functions over the headless
[`@fluxgantt/core`](https://www.npmjs.com/package/@fluxgantt/core) engine. MIT.

> Not published to npm yet (`private` in the repository).

## Requirements

- Angular `^22` (signal inputs and outputs; zoneless or zone.js).
- A runtime with `Temporal`, or `@js-temporal/polyfill` assigned to `globalThis.Temporal`
  (about 45.8 KiB gzip, not included in any FluxGantt size figure).

## Usage

```ts
import { Component } from '@angular/core';
import { FluxGantt, type TaskInput, type TaskMovedEvent } from '@fluxgantt/angular';
import { toTaskId } from '@fluxgantt/core';

@Component({
  selector: 'app-plan',
  imports: [FluxGantt],
  template: `
    <fg-gantt
      [tasks]="tasks"
      (taskMoved)="onMoved($event)"
      (ready)="$event.scrollToTask(first)"
      style="height: 420px"
    />
  `,
})
export class PlanComponent {
  readonly first = toTaskId('design');
  readonly tasks: TaskInput[] = [
    { id: this.first, name: 'Design', start: '2026-08-03', end: '2026-08-05', progress: 1, type: 'task' },
  ];

  onMoved({ task, prevStart }: TaskMovedEvent): void {
    console.log(task.name, prevStart);
  }
}
```

The host element is the chart container, so size it with ordinary CSS. To use your own element,
write the attribute form: `<section fgGantt [tasks]="tasks"></section>`.

## Uncontrolled data

Every config input (`tasks`, `dependencies`, `calendar`, `viewMode`, `density`, `locale`, `ariaLabel`,
`messages`, `canvasViewportHeight`, `readOnly`, `enableDependencyDrag`, `rtl`, `enableCriticalPath`, `schedulingMode`,
`historyLimit`, `initialCollapsed`, `rollup`) is **read once**, when the instance is created. The
instance is the source of truth afterwards: mutate through it. To apply a construction-time input
again, recreate the component (for example with `@for (... ; track viewMode)`).

`theme` (defaults to `'light'`, pass `'auto'` to follow the OS) and `onTaskChange` are the two live
inputs.

## The instance

`instance` is a signal holding the full core instance with rendering, viewport and theme methods:

```ts
readonly gantt = viewChild.required(FluxGantt);

add(task: TaskInput) {
  this.gantt().instance()?.addTask(task);
}
```

It is undefined before the component's `ngOnInit`. The chart is mounted after the first browser
render: use `(ready)` for work that needs the DOM.

## Outputs

`ready`, `taskAdded`, `taskUpdated`, `taskMoved` (`{ task, prevStart }`), `taskResized`
(`{ task, prevDuration }`), `taskProgressed` (`{ task, prevProgress }`), `taskRemoved`,
`dependencyAdded`, `dependencyRemoved`, `criticalPathComputed`, `taskActivated`,
`taskContextRequested`. Outputs are synchronous, so `$event.preventDefault()` works.

## Your own container: `injectFluxGantt`

```ts
readonly chart = viewChild<ElementRef<HTMLElement>>('chart');
readonly gantt = injectFluxGantt(this.chart, () => ({ tasks: this.tasks, theme: this.theme() }));
```

Call it in a field initializer or constructor. The config function is read after the first render;
return stable array references. The chart follows the element, so it may live inside `@if`.
Subscribe to events with `this.gantt.instance()?.on(...)` (or in an `effect`).

## Server rendering

The server renders an empty host element; the chart is created headless there and mounted only in
the browser. `injectFluxGantt` creates nothing on the server.

## Zones

The chart is mounted outside Angular's zone, so pointer moves and scrolling do not run change
detection. Outputs, `onTaskChange` and `beforeCommit` run inside the zone. Listeners you add with
`instance.on(...)` run wherever core emits: wrap them in `NgZone.run` if a zone.js app needs it.

## Grid columns and cell editing (beta)

`@fluxgantt/angular/grid` exports `FluxGanttGrid` (`<fg-gantt-grid>`) and `injectFluxGanttGrid`.
`@fluxgantt/angular/grid-editing` exports `FluxGanttGridEditing` (`<fg-gantt-grid-editing>`) and
`injectFluxGanttGridEditing`. A chart that imports neither ships no grid code.

```ts
readonly columns: GridColumnInput[] = [{ id: 'name' }, { id: 'start' }, { id: 'duration' }];
```

```html
<fg-gantt-grid-editing
  [tasks]="tasks"
  [gridColumns]="columns"
  (columnResized)="save($event.widths)"
  (cellEditRequested)="maybeOpenOwnEditor($event)"
/>
```

`gridColumns` changes are applied with `setGridColumns` (no remount). Pass a **new array**: in-place
mutation is not observed. Define column `value` / `format` / `editor` functions once. A re-apply
keeps the width the user dragged for every column whose declared `width` did not change, and waits
while a cell is being edited. Widths are never persisted by the library.

## License

MIT
