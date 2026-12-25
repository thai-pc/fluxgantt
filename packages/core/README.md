# @fluxgantt/core

The headless engine behind [FluxGantt](https://github.com/thai-pc/fluxgantt) — a TypeScript-first,
MIT-licensed Gantt chart library. State, scheduling and compute run without a DOM; rendering,
interaction and IO are opt-in mixins on their own subpath exports, so you only ship what you use.

- **Docs:** https://fluxgantt.thai-pc.com
- **Repository:** https://github.com/thai-pc/fluxgantt

## Install

```bash
pnpm add @fluxgantt/core
```

Date and time maths use the [Temporal API](https://tc39.es/proposal-temporal/docs/). On a runtime
without it, also install the optional peer dependency:

```bash
pnpm add @js-temporal/polyfill
```

and install it once at your entry point, before the first `createGantt()`. Core never imports it
itself, and throws "Temporal API is not available" when there is no global `Temporal`:

```ts
import { Temporal } from '@js-temporal/polyfill';

// Once, before the first createGantt(). A no-op where Temporal is native.
(globalThis as unknown as { Temporal?: typeof Temporal }).Temporal ??= Temporal;
```

Not every browser ships Temporal natively yet (check your target browsers), and
neither do Node 22 and 24.

It is optional **at runtime only** — the bundle contains no polyfill code, and `getTemporal()`
reads `globalThis.Temporal`, so a runtime with native Temporal needs nothing installed. But the
published `.d.ts` files re-export `Temporal.ZonedDateTime` from `@js-temporal/polyfill`, which is
the only accurate type for what those APIs accept: `temporal-spec`'s structurally-different
`Duration.round` overloads make polyfill instances non-assignable, and the TS 6 global
(`lib.esnext.temporal`) does not exist before TypeScript 6. So **TypeScript consumers should
install it even on a native-Temporal runtime**, at least as a devDependency — otherwise
`skipLibCheck: false` reports `TS2307` against our declaration files. `skipLibCheck: true` (the
`tsc --init` default) hides it either way.

## Quick start

```ts
import { createGantt, toTaskId } from '@fluxgantt/core';
import { withRender } from '@fluxgantt/core/render';
import { withInteraction } from '@fluxgantt/core/interaction';

// Rendering and interaction are opt-in mixins — a headless consumer (server-side
// scheduling, tests) never downloads them. Compose both for a live, editable chart.
const gantt = withInteraction(
  withRender(
    createGantt({
      tasks: [
        { id: toTaskId('design'), name: 'Design', start: '2026-08-03', end: '2026-08-05', progress: 1, type: 'task' },
        { id: toTaskId('build'), name: 'Build', start: '2026-08-05', end: '2026-08-10', progress: 0.6, type: 'task' },
        { id: toTaskId('review'), name: 'Review', start: '2026-08-10', end: '2026-08-12', progress: 0, type: 'task' },
        { id: toTaskId('launch'), name: 'Launch', start: '2026-08-12', end: '2026-08-12', progress: 0, type: 'milestone' },
        { id: toTaskId('docs-task'), name: 'Write docs', start: '2026-08-06', end: '2026-08-11', progress: 0.2, type: 'task' },
      ],
      dependencies: [
        { from: toTaskId('design'), to: toTaskId('build'), type: 'FS' },
        { from: toTaskId('build'), to: toTaskId('review'), type: 'FS' },
      ],
    }),
  ),
);

gantt.on('task:moved', (task, prevStart) => {
  console.log(`${task.name} moved from ${prevStart}`);
});

gantt.mount(document.getElementById('gantt')!);
```

## Entry points

`createGantt()` on its own is headless — it never touches the DOM, so it runs in Node, in a
Worker, and in tests. Each capability is a separate subpath, and each is tree-shakable because it
is a function, not a prototype method:

| Import | Adds |
|---|---|
| `@fluxgantt/core` | `createGantt()`, the task/dependency stores, critical path, working calendar |
| `@fluxgantt/core/io` | `withIo()` — JSON/CSV import & export, PNG/SVG export |
| `@fluxgantt/core/render` | `withRender()` — SVG renderer, with an automatic Canvas fallback above 2000 tasks |
| `@fluxgantt/core/interaction` | `withInteraction()` — drag-move, drag-resize, draw dependencies, keyboard navigation, undo/redo and zoom shortcuts |
| `@fluxgantt/core/theme` | `withTheme()` — light/dark and `--fg-*` design tokens |
| `@fluxgantt/core/responsive` | `withResponsive()` — touch gestures and a layout that adapts to the container |
| `@fluxgantt/core/viewport` | `withViewport()` — `scrollToTask`, `scrollToDate`, `setDensity` |
| `@fluxgantt/core/conflicts` | `withConflicts()` — `detectConflicts()` and the `conflict:detected` event (headless) |
| `@fluxgantt/core/edit-hooks` | `withEditHooks()` — `task:activated` / `task:context-requested` for your own dialogs and menus |
| `@fluxgantt/core/rtl` | `withRtl()` — mirrored right-to-left chart |
| `@fluxgantt/core/grid` | `withGrid()` — pinned columns and grid CSV export (beta) |
| `@fluxgantt/core/grid-editing` | `withGridEditing()` — inline cell editors (beta) |

`importJson` and `importCsv` treat their input as untrusted and reject, by default, a task name over
500 characters or a parent chain over 100 deep. The chart itself has no such limits, so to re-import
an export of your own that exceeds them, pass higher ones:
`importJson(json, { limits: { maxNameLength: 1000, maxHierarchyDepth: 200 } })`.

## Built in, no extra import

The base instance — `createGantt()` alone, before any mixin — already carries these. Each is
documented in full in the [API reference](https://fluxgantt.thai-pc.com/docs/api).

```ts
// Undo/redo. One entry per gesture, not per internal write: a cascading drag or a
// multi-select delete undoes in a single step.
gantt.undo();  gantt.redo();
gantt.on('history:changed', ({ canUndo, canRedo }) => {
  undoButton.disabled = !canUndo;
  redoButton.disabled = !canRedo;
});

// Zoom. Works headlessly; when mounted, the centered date stays centered.
gantt.zoomTo('month');   // 'day' | 'week' | 'month' | 'quarter' | 'year'
gantt.zoomIn();  gantt.zoomOut();  gantt.getViewMode();

// Selection — hierarchical: selecting a parent selects its descendants too.
gantt.select(toTaskId('build'));  gantt.selectAll();  gantt.deselect();
gantt.getSelection();

// Duplicate one task, or the whole selection when the argument is omitted.
gantt.duplicateTask();
```

With `withInteraction()` and a mounted chart, the same operations are bound to
<kbd>Ctrl/Cmd+Z</kbd>, <kbd>Ctrl/Cmd+Shift+Z</kbd>, <kbd>Ctrl/Cmd+D</kbd>,
<kbd>Ctrl/Cmd+±</kbd> and <kbd>Ctrl</kbd>+wheel. Drag also has a keyboard alternative on the
focused row (WCAG 2.1.1 Keyboard; the single-pointer alternative to dragging that SC 2.5.7 asks for is a control in your own UI that calls `moveTask()` / `resizeTask()`): <kbd>Alt+←/→</kbd> moves it one day, <kbd>Alt+Shift+←/→</kbd>
resizes its end, and <kbd>Shift+↑/↓</kbd> then <kbd>Alt+Enter</kbd> links the range anchor to the
focused row. These are off under `readOnly`.

## Bundle size

Measured gzip against real fixtures in CI (every row is a hard budget that fails CI, except
`+ withRender()`, which is tracked report-only):

| Composition | gzip |
|---|---|
| `createGantt()` alone | 9.03 KiB |
| `+ withRender()` | 16.50 KiB |
| `+ withRender() + withInteraction()` | 22.05 KiB |
| `+ withIo() + withRender() + withInteraction()` | 26.98 KiB |
| every mixin, including grid and grid editing | 39.75 KiB |

These figures **exclude the Temporal polyfill**: core bundles none and reads `globalThis.Temporal`.
Runtimes without native Temporal (Node 22/24, older browsers) need `@js-temporal/polyfill`, about **45.8 KiB gzip**
(`0.5.1` with `jsbi`, minified), on top of the table; runtimes with native Temporal pay nothing.

## Framework wrappers

[`@fluxgantt/react`](https://www.npmjs.com/package/@fluxgantt/react) ·
[`@fluxgantt/vue`](https://www.npmjs.com/package/@fluxgantt/vue)

## License

MIT
