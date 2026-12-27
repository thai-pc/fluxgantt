# @fluxgantt/vue

## 0.8.2

### Patch Changes

- Updated dependencies [f3a572b]
  - @fluxgantt/core@0.16.0

## 0.8.1

### Patch Changes

- Updated dependencies [94a69a1]
  - @fluxgantt/core@0.15.1

## 0.8.0

### Minor Changes

- 2c85c2a: `useFluxGantt` (and the grid hooks and composables) now follows its container element: a chart whose
  container appears after the first render, or is replaced, mounts there instead of staying blank.
  
  Vue: the `<FluxGantt>` template ref now has `instance`, the real `GanttInstance`. Pass it to core
  mixins (`withIo(ganttRef.value.instance)`); passing the ref itself throws. Existing method calls on
  the ref are unchanged.
  
  Beta: `FluxGanttGridRef` and `FluxGanttGridEditingRef` also type `instance` with their grid capabilities.
  Additive for `FluxGanttRef` and `useFluxGantt().instance`: the same members as before, plus `instance`.
  
  READMEs: Temporal polyfill setup and server rendering notes; `rtl` and `enableCriticalPath` in the
  list of construction-time props.

### Patch Changes

- Updated dependencies [8df7789]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [754d7f4]
- Updated dependencies [4ae874b]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
- Updated dependencies [30dde71]
  - @fluxgantt/core@0.15.0

## 0.7.7

### Patch Changes

- Updated dependencies [fd83748]
- Updated dependencies [6bbce93]
  - @fluxgantt/core@0.14.0

## 0.7.6

### Patch Changes

- Updated dependencies [5afe5ae]
  - @fluxgantt/core@0.13.5

## 0.7.5

### Patch Changes

- Updated dependencies [9e14831]
  - @fluxgantt/core@0.13.4

## 0.7.4

### Patch Changes

- Updated dependencies [665ad40]
  - @fluxgantt/core@0.13.3

## 0.7.3

### Patch Changes

- Updated dependencies [d4c0176]
  - @fluxgantt/core@0.13.2

## 0.7.2

### Patch Changes

- Updated dependencies [24fe623]
  - @fluxgantt/core@0.13.1

## 0.7.1

### Patch Changes

- Updated dependencies [271dfad]
  - @fluxgantt/core@0.13.0

## 0.7.0

### Minor Changes

- ff7329f: A mounted chart now recomputes the critical path only after an edit that can change the schedule
  (tasks added, removed or reordered, `start`/`end`/`duration`, dependencies), not after a rename,
  progress or colour change. New `enableCriticalPath?: boolean` option (default `true`): `false`
  stops the chart from computing or highlighting the critical path. `computeCriticalPath()` is
  unaffected.

### Patch Changes

- Updated dependencies [1dc6a26]
- Updated dependencies [e9f26ce]
- Updated dependencies [ff7329f]
  - @fluxgantt/core@0.12.0

## 0.6.1

### Patch Changes

- Updated dependencies [8af0f66]
  - @fluxgantt/core@0.11.1

## 0.6.0

### Minor Changes

- 3d5c152: Two new opt-in entries that bring the core grid to Vue: `@fluxgantt/vue/grid` exports `<FluxGanttGrid>` (and `useFluxGanttGrid`), and `@fluxgantt/vue/grid-editing` exports `<FluxGanttGridEditing>` (and `useFluxGanttGridEditing`). They are `<FluxGantt>` composing `withGrid` (and, for the second, `withGridEditing` after it; `withRtl` stays last). A chart that does not import them ships no grid code: the default `@fluxgantt/vue` entry, its props, emits and API report are unchanged.
  
  Beta (the core grid is `@beta`, so these entries are too): `<FluxGanttGrid>` adds the props `gridColumns` and `gridOptions` (`collapseBelow`, `durationUnit`, `resizable`) and the emit `column-resized` to `<FluxGantt>`'s; `<FluxGanttGridEditing>` adds the prop `gridEditing` (`isEditable`, `beforeCommit`, `activate`, `commitOnBlur`) and the emit `cell-edit-requested` (call `payload.preventDefault()` synchronously to replace the built-in editor). The exposed instance is the full instance, so it also carries `getGridColumns`, `setGridColumns`, `resizeGridColumn` and `exportGridCsv`, and for the editing entry `startCellEdit`, `cancelCellEdit` and `isEditingCell`.
  
  `gridColumns` is read when the chart is created; a later change (a new array, a `ref` replaced, or an in-place edit of a reactive array) is applied with `setGridColumns` (one repaint, never a remount) when the columns differ structurally: ids, widths, headers, bounds, alignment and the identity of the `value`, `format` and `editor` functions. A re-apply keeps the live width of every column whose declared `width` did not change (a changed declared width wins), so re-passing the same columns never resets a user resize (to reset: change the widths, call `setGridColumns` on the exposed instance, or change the key). While a cell is being edited the re-apply waits and happens once when the edit ends, so an open editor and its text are never lost. Persist `payload.widths` from `column-resized` and pass them back as `width`. A new function identity on every change (an inline `value` arrow in a template expression) repaints the grid each time (and holds back an open editor) and logs ONE dev warning per component: define the functions once, outside `setup`. Invalid columns throw a `RangeError` (at construction, wrapped with the usual "invalid initial config" context). `gridOptions`, `activate` and `commitOnBlur` are construction-time only (changing them, or adding `isEditable` / `beforeCommit` after the first render, logs one dev warning; change `:key` to remount); `isEditable` and `beforeCommit` follow the latest prop.
  
  Bundle cost (gzip, minified, excluding vue and core): the default entry grows by about 42 B for the internal seam that the new entries share (the props, emits and event bridge of `<FluxGantt>` are exported to them; `useFluxGantt` delegates to a shared composable); the grid entries are measured in the PR.

### Patch Changes

- 3d5c152: The dev-only warnings (`tasks` / `dependencies` changed identity after construction) are now removed by a production build. They were guarded by `typeof process !== 'undefined' && process.env?.NODE_ENV === 'production'`, which in a browser bundle (where `process` is undefined at runtime) evaluated to "development", so the warnings fired and their text shipped in production. They now use the bare `process.env.NODE_ENV !== 'production'` expression that bundlers replace (esbuild and Vite `define`, webpack `DefinePlugin`), inside a `try` for an unbundled load without a `process` global (no warnings there).
- Updated dependencies [5f31ed6]
- Updated dependencies [2ce7541]
  - @fluxgantt/core@0.11.0

## 0.5.2

### Patch Changes

- Updated dependencies [e51f0ec]
- Updated dependencies [364b1a9]
  - @fluxgantt/core@0.10.0

## 0.5.1

### Patch Changes

- Updated dependencies [5440bf3]
- Updated dependencies [88f4e8c]
- Updated dependencies [8199489]
- Updated dependencies [2233a76]
  - @fluxgantt/core@0.9.0

## 0.5.0

### Minor Changes

- b4ee2ac: Bridge the core `task:updated` event into the wrappers: React gets an `onTaskUpdated` prop and Vue gets a `task-updated` emit, both receiving core's `TaskUpdatedPayload` (`taskId`, `task`, `prev`, `changed`). `TaskUpdatedPayload` is re-exported from both packages.
  
  Beta: `onTaskUpdated` and `task-updated` are `@beta`, following the core event, and may change in any minor release.

### Patch Changes

- Updated dependencies [6d5b1a1]
- Updated dependencies [62c4efc]
  - @fluxgantt/core@0.8.0

## 0.4.3

### Patch Changes

- 2306ca7: `homepage` and docs links now point to https://fluxgantt.thai-pc.com.
- ce96e51: Fix TypeScript types for CommonJS consumers. Every entry point shared one `.d.ts` for both the `import` and `require` conditions, so a `node16`/`nodenext` project compiling to CJS saw the ESM declarations of a CJS file ("masquerading as ESM"). The `exports` map now nests `types` per condition: `.d.ts` for `import`, the already-emitted `.d.cts` for `require`. No runtime change.
  
  Heads-up for projects that mix `.cts` and `.mts` files under `nodenext`: the `require` and `import` conditions now resolve to separate declaration files, so classes such as `TaskStore`, `DependencyStore`, `SelectionStore`, `CollapseStore`, `CyclicDependencyError` and `IoValidationError` are distinct types across that boundary at compile time. At runtime they were already two distinct classes (`instanceof` fails across formats); the types now say so. Interfaces such as `GanttInstance` are unaffected.
- Updated dependencies [01cfd73]
- Updated dependencies [2306ca7]
- Updated dependencies [ce96e51]
- Updated dependencies [01cfd73]
- Updated dependencies [ce96e51]
  - @fluxgantt/core@0.7.1

## 0.4.2

### Patch Changes

- Updated dependencies [5b7bed3]
- Updated dependencies [d1d9d43]
  - @fluxgantt/core@0.7.0

## 0.4.1

### Patch Changes

- Updated dependencies [62ec467]
- Updated dependencies [2a87076]
- Updated dependencies [941bc00]
- Updated dependencies [c4d4d6a]
- Updated dependencies [0109f02]
  - @fluxgantt/core@0.6.0

## 0.4.0

### Minor Changes

- 630bc02: Right-to-left charts. New subpath `@fluxgantt/core/rtl` exports `withRtl()` (no new methods) and `GanttConfig` gains `rtl?: boolean` (default `false`, read only by `withRtl`, inert without it, construction-time only). With `rtl: true` the whole chart is mirrored in both renderers: the earliest date and the label column sit at the right, text stays upright and gets an RTL base direction, the container gets `dir="rtl"` (restored on unmount), and `exportSvg()` / `exportPng()` (SVG and Canvas mode) export the mirrored chart. Zoom anchoring, `scrollToTask()` and `scrollToDate()` use the logical scroll offset of a RTL scroll container (`scrollLeft` runs from 0 down to negative). Dragging a bar visually left moves it later; resize grabs the visually-left (end) edge; the link rubber band starts at the mirrored handle; Canvas hit-testing, the drag overlay and edit-hook label classification follow the mirror. Not included: translated built-in strings (use `messages`), a runtime toggle, left-edge resize. See the new "Right-to-left charts" docs page.
  
  Additions to published types (all optional, marked for `withRtl`; do not rely on them): `SvgRendererOptions.onPaint`, `CanvasRendererOptions.rtl` and `InteractiveRendererHandle.mirrorX` (the single "is mirrored" predicate); `hitTestRow` results gain an optional `onLabel`. The new `with-rtl` size fixture is `withRender + withRtl`; every existing fixture grew by at most 61 B (hello world, `+ withIo` and `+ withConflicts` by 0 B) and no existing limit moved.
  
  `@fluxgantt/react` and `@fluxgantt/vue`: new `rtl` prop (construction-time; change `key` to switch). Both compose `withRtl` unconditionally, which is a no-op unless `rtl` is true; the cost is about 400 B gzip in every wrapper bundle, including left-to-right ones (a deliberate choice: one composition, no dynamic import).

### Patch Changes

- Updated dependencies [acaf680]
- Updated dependencies [1669969]
- Updated dependencies [92f5958]
- Updated dependencies [128700d]
- Updated dependencies [630bc02]
- Updated dependencies [d7d27db]
- Updated dependencies [9702f98]
  - @fluxgantt/core@0.5.0

## 0.3.1

### Patch Changes

- Updated dependencies [7d4664d]
- Updated dependencies [370c132]
- Updated dependencies [3480f95]
- Updated dependencies [0c280ad]
  - @fluxgantt/core@0.4.0

## 0.3.0

### Minor Changes

- a733406: Forward every `GanttConfig` field and declare it as a prop. `ariaLabel`, `messages`, `theme`,
  `canvasViewportHeight`, `schedulingMode`, `historyLimit`, `initialCollapsed` and `rollup` were not
  declared in `<FluxGantt>`'s `props`, so Vue treated them as fallthrough attributes and set them on
  the root `<div>` (for example an `arialabel` DOM attribute) instead of configuring the chart. They
  now reach `createGantt` and no longer fall through. Note the visible consequence for accessibility:
  `aria-label="Plan"` (kebab-case) used to land on the root `<div>`; Vue now camelizes it to the
  `ariaLabel` prop, so it names the chart's `<svg>` instead. Update CSS or test selectors that matched
  `[aria-label]` on the container. The `theme` prop is validated (`'light' | 'dark' | 'auto'`). A new `CONFIG_DISPOSITION` table makes the
  compiler fail when core adds a config key the wrapper does not account for.
  
  `theme` is reactive: the wrapper now composes `withTheme`, so changing the prop calls `setTheme()`,
  and `setTheme` / `getTheme` / `getResolvedTheme` (`ThemeCapability`) are available on the exposed
  ref and on `useFluxGantt().instance`. One deliberate exception to "unset means the core default":
  an unset `theme` is `'light'` here, not core's `'auto'`, so existing charts do not turn dark on a
  dark-mode OS after upgrading. Pass `theme="auto"` to follow the OS. Anything that hand-implements
  `FluxGanttRef` (for example a test mock) now needs the three theme methods.

### Patch Changes

- Updated dependencies [a733406]
- Updated dependencies [75db6a1]
  - @fluxgantt/core@0.3.1

## 0.2.0

### Minor Changes

- bbfeebf: Add `task-activated` and `task-context-requested` emits (the `task:activated` and
  `task:context-requested` core events) and an `enableDependencyDrag` prop. The wrapper now composes
  `withEditHooks`, about 0.9 KiB gzip. Call `payload.preventDefault()` in the handler to suppress the
  native context menu.
- bbfeebf: Add `scrollToTask()`, `scrollToDate()` and runtime `setDensity()` as an opt-in `withViewport()`
  mixin on the new `@fluxgantt/core/viewport` subpath. `scrollToTask` scrolls a task's row and bar
  into view (expanding collapsed ancestors by default, never moving focus or selection),
  `scrollToDate` scrolls horizontally to a date, and `setDensity` changes row density on a live chart
  while keeping the top visible row in place. `viewport:changed` gains an optional `density` field
  (present only when emitted by `setDensity`). After `setDensity()` is called, `withResponsive` stops
  switching density. `@fluxgantt/react` and `@fluxgantt/vue` compose `withViewport`, so the methods
  are available on `FluxGanttRef` and the `useFluxGantt` instance.

### Patch Changes

- Updated dependencies [bbfeebf]
- Updated dependencies [bbfeebf]
- Updated dependencies [bbfeebf]
- Updated dependencies [bbfeebf]
- Updated dependencies [bbfeebf]
- Updated dependencies [bbfeebf]
- Updated dependencies [bbfeebf]
  - @fluxgantt/core@0.3.0

## 0.1.2

### Patch Changes

- Updated dependencies [020c4fc]
  - @fluxgantt/core@0.2.1

## 0.1.1

### Patch Changes

- 6928a33: Add npm registry metadata (`repository`, `homepage`, `bugs`, `keywords`, `author`) to the
  published packages, so the package page links back to the source directory and the docs site.
- 5a66fb1: Include `CHANGELOG.md` in the published tarball, so the release notes changesets generates are
  visible to consumers on npm rather than only on GitHub.
- 0bde36a: Ship a real `LICENSE` in each package tarball, and document why the published `.d.ts` files import
  the `Temporal` type from `@js-temporal/polyfill`.
  
  pnpm already injected the workspace-root LICENSE at pack time, so this changes nothing for anyone
  installing from a pnpm-built tarball. It matters because the license text no longer depends on
  which packer ran: `files` now lists `LICENSE` explicitly, and the file is a real copy in each
  package (`npm pack` does not follow symlinks).
  
  The Temporal note is documentation only — no code moved. `@js-temporal/polyfill` stays an optional
  peer, correctly: core bundles none of it and resolves `globalThis.Temporal` at runtime. But the
  type import in the shipped declarations means a TypeScript consumer compiling with
  `skipLibCheck: false` needs the package installed even on a native-Temporal runtime. Both ways out
  were measured and are worse — `temporal-spec`'s `Duration.round` overloads make real polyfill
  instances non-assignable (`TS2345` at the consumer's call site), and TypeScript's built-in
  `lib.esnext.temporal` does not exist before TypeScript 6 — so the README and the installation page
  now say plainly what to install and why.
- 8ca882d: Ship a README with each package, so npmjs.com renders install instructions, a runnable example
  and a link to the docs instead of an empty page.
- Updated dependencies [cb53a4e]
- Updated dependencies [6928a33]
- Updated dependencies [58284cf]
- Updated dependencies [c103cfd]
- Updated dependencies [5a66fb1]
- Updated dependencies [5e4c470]
- Updated dependencies [31c1296]
- Updated dependencies [334debe]
- Updated dependencies [0bde36a]
- Updated dependencies [8ca882d]
- Updated dependencies [4ad3ec0]
  - @fluxgantt/core@0.2.0

## 0.1.0

### Minor Changes

- 9cbeb9d: feat(vue): add the `@fluxgantt/vue` wrapper

  New package: an idiomatic Vue 3 wrapper for `@fluxgantt/core`'s `createGantt()` facade.

  - `<FluxGantt>` — the primary component (a `defineComponent` + render function in plain `.ts`,
    deliberately not a `.vue` SFC; consumers still use it from ordinary SFC templates). Renders a
    container `<div>` and mounts the chart into it. `expose()`s the full `GanttInstance` via a
    template ref (pre-bound so it survives Vue's expose-proxy `this`-rebinding vs core's private
    fields).
  - `useFluxGantt(config)` — the lower-layer composable it wraps, returning `{ containerRef, instance }`.
  - Eight discrete typed emits, one per core event: `@task-added`/`@task-moved`/`@task-resized`/
    `@task-progressed`/`@task-removed`/`@dependency-added`/`@dependency-removed`/
    `@critical-path-computed`. `onTaskChange` stays a config prop passed to `GanttConfig`.

  Uncontrolled-first (tasks/dependencies read once at construction; the instance is the source of
  truth afterwards). `unmount()` on teardown, never `destroy()`. `vue: ^3.4.0` peer, Vue 3 only.
  Built with tsup + `tsc` (no SFC toolchain, no `vue-tsc`). Invalid initial config re-throws with
  an `@fluxgantt/vue`-tagged message. `viewMode`/`density`/`locale`/`readOnly`/`calendar` are
  construction-only (use `:key`-remount to change); the component is client-only (wrap in
  `<ClientOnly>` under Nuxt). Not in v1: controlled task syncing, SSR, Svelte/Angular.

### Patch Changes

- 7986f80: refactor(core)!: split the monolithic `Gantt` facade into a base instance plus three opt-in capability mixins

  **Breaking change.** `createGantt(config)` now returns the _headless base_ instance only. The
  IO, rendering and interaction methods it used to carry are opt-in mixins, each on its own
  subpath export:

  | Subpath                       | Mixin             | Adds                                                                                                                       |
  | ----------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
  | `@fluxgantt/core/io`          | `withIo`          | `exportJson`/`exportCsv`/`exportSvg`/`exportPng`, `importJson`/`importCsv`                                                 |
  | `@fluxgantt/core/render`      | `withRender`      | `mount()`, `unmount()`, `refresh()`                                                                                        |
  | `@fluxgantt/core/interaction` | `withInteraction` | no new methods — wires drag-move/resize, drag-create-dependency, click-select and keyboard navigation into every `mount()` |

  ```ts
  import { createGantt, toTaskId } from '@fluxgantt/core';
  import { withRender } from '@fluxgantt/core/render';
  import { withInteraction } from '@fluxgantt/core/interaction';

  const gantt = withInteraction(withRender(createGantt({ tasks })));
  gantt.mount(document.getElementById('gantt')!);
  ```

  Each mixin returns the _same_ instance (augmented in place) with a widened type, so application
  order does not matter — but **apply every mixin before the first `mount()` call**: interaction
  hooks are consulted while a mount is being built, so composing `withInteraction` onto an
  already-mounted instance takes effect only on the next mount. This is a documented v1 limitation.

  **Why.** Class prototype methods can never be tree-shaken. As one monolithic class, the facade
  billed every consumer for the IO, render _and_ interaction bytes whether they called them or not
  — a headless server-side scheduling consumer downloaded the SVG renderer, and a read-only chart
  downloaded the CSV exporter. The budget had ~0.25 KiB of headroom left before this change.

  **Measured effect** (gzip, esbuild fixture bundles in `packages/core/size-limit/`):

  | Fixture                             | Before   | After         |
  | ----------------------------------- | -------- | ------------- |
  | `createGantt()` only                | 22.3 KiB | **7.51 KiB**  |
  | `+ withIo`                          | —        | 12.45 KiB     |
  | `+ withRender`                      | —        | 13.47 KiB     |
  | `+ withRender + withInteraction`    | —        | 17.40 KiB     |
  | everything (≡ the pre-split facade) | 34.9 KiB | **22.01 KiB** |

  `.size-limit.json` now enforces one budget per fixture. The old file-based "Full core" check on
  `dist/index.js` is gone: `tsup`'s code splitting moves shared code into `chunk-*.js`, so reading
  that one file's size no longer reflects what any consumer actually downloads. The `kitchen-sink`
  fixture replaces it.

  **Barrel trimming.** `createSvgRenderer`, `CANVAS_AUTO_SWITCH_THRESHOLD`, the `enableDrag*`/keyboard/selection helpers and the
  `exportJson`/`importCsv`-family free functions are no longer re-exported from `@fluxgantt/core`.
  Import them from `@fluxgantt/core/render`, `/interaction` and `/io` respectively — re-exporting
  them from the root barrel pinned the renderer and the IO layer into every consumer's module
  graph, defeating the split.

  **Migration.** Wrap your `createGantt()` call in the mixins for the capabilities you use:

  ```diff
  -const gantt = createGantt({ tasks });
  +const gantt = withInteraction(withRender(createGantt({ tasks })));
  ```

  `@fluxgantt/react` and `@fluxgantt/vue` compose `withRender` + `withInteraction` internally, so
  their public surface is unchanged — a wrapper is by definition a rendering, interactive consumer.
  They deliberately do _not_ compose `withIo`, so wrapper users who never import or export stop
  paying for that code.

- Updated dependencies [9d8a42d]
- Updated dependencies [f040cf9]
- Updated dependencies [02a9e59]
- Updated dependencies [59df15a]
- Updated dependencies [d4f26e7]
- Updated dependencies [f3f107a]
- Updated dependencies [1ca8a67]
- Updated dependencies [47c1a40]
- Updated dependencies [4f192b2]
- Updated dependencies [d3422c6]
- Updated dependencies [5fc8746]
- Updated dependencies [7f4df10]
- Updated dependencies [731902f]
- Updated dependencies [df70560]
- Updated dependencies [d4655c0]
- Updated dependencies [ce92382]
- Updated dependencies [7986f80]
- Updated dependencies [6096edb]
- Updated dependencies [078ba05]
- Updated dependencies [26eb3d6]
- Updated dependencies [6e3bee5]
- Updated dependencies [fc07b88]
- Updated dependencies [a87302b]
- Updated dependencies [a88271f]
- Updated dependencies [2c76e69]
- Updated dependencies [e2b4a28]
- Updated dependencies [a69b85e]
- Updated dependencies [5ee6168]
- Updated dependencies [95db331]
- Updated dependencies [4632393]
  - @fluxgantt/core@0.1.0
