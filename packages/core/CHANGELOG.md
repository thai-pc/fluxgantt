# @fluxgantt/core

## 0.16.0

### Minor Changes

- f3a572b: `task.constraint` now takes effect in the critical path and in the `auto` cascade (it was stored but
  ignored). `must-start-on` / `must-finish-on` pin a task, `*-no-earlier-than` delays it,
  `*-no-later-than` shows as negative slack; `alap` is still not applied.
  
  Beta: `computeCriticalPath` applies these rules by default; a `resolveConstraint` option replaces
  them.

## 0.15.1

### Patch Changes

- 94a69a1: `withIo()` now accepts a Vue template ref (it uses the ref's `instance`) instead of throwing. A grid column
  resize that would make the chart too wide for a `<canvas>` is refused (`resizeGridColumn` returns `false`)
  instead of throwing, and `setGridColumns` leaves the columns unchanged when it throws.

## 0.15.0

### Minor Changes

- 4ae874b: Fix data loss and ordering problems in undo/redo, and a stale `computed()`.
  
  - Undoing `addTask` no longer also deletes tasks that already named the new id as their `parent`.
  - Undoing a removal puts tasks and dependencies back in their original order instead of at the end.
  - `computed()` keeps updating when its first read is `peek()`.
  
  Beta: `TaskStore.remove(id, only?)` accepts `only` to remove one task and leave its descendants.

### Patch Changes

- 8df7789: Two working-calendar fixes.
  
  - A far-off date (year 9999 or 100000) in a time zone with daylight saving no longer freezes the page. Measuring more than 20,000 weeks (about 380 years) across offset changes now throws the calendar's "max iteration guard" error; zones without offset changes are unaffected. The `task:resized` payload reports `Infinity` when the previous span cannot be measured.
  - Overlapping `workingHours` windows (for example 09:00-13:00 and 12:00-17:00) now count the shared time once in durations, slack and the grid, matching how dates are added.
- 30dde71: In Canvas mode, clicking a row now moves keyboard focus to it, so the arrow keys continue from the clicked row (as in SVG mode).
- 30dde71: The Canvas renderer restores the host container's inline `height` and `overflow-y` when it is destroyed.
- 30dde71: A paint error no longer escapes the call that triggered it. A mounted Canvas chart that outgrows the browser's `<canvas>` size limit (a far-future task, `zoomTo('day')`) now swaps to SVG and emits `renderer:selected` again, instead of throwing out of the mutation and freezing.
- 30dde71: Canvas scroll, resize and focus repaints reuse the layout (time range, rows, grid columns, bars) instead of recomputing it every frame: about 100-170 ms down to 6 ms per frame at 2,100-10,000 tasks over 700 days.
- 30dde71: The Canvas renderer warns about tasks that end before they start once per data change, not on every scroll frame.
- 30dde71: A right or middle button press no longer starts a drag, and a mouse drag whose `pointerup` was lost (context menu, window switch) is cancelled instead of following the pointer.
- 754d7f4: Fix JSON and CSV import/export problems.
  
  - `importCsv` no longer merges rows silently: a quote in the middle of an unquoted field is an ordinary character, and an unterminated quoted field or text after a closing quote is now rejected.
  - `importCsv` and `importJson` accept a leading byte order mark, and `importCsv` ignores blank lines at the end.
  - Importers accept the `rgb()`, `rgba()`, `hsl()` and `hsla()` colors the renderers paint, so an exported chart can be imported again.
  - CSV export also guards a formula trigger that follows a line break inside a cell (or quotes after a `;` or line break). A multi-line note with a line starting with `-` or `+` now gets a `'` in front of that line.
  - Exports leave out a non-finite `priority` or `duration`, which the importers reject.
- 30dde71: `withResponsive()` now removes its injected stylesheet, listeners and `ResizeObserver` on `unmount()` and on a remount, not only on `destroy()`.
- 30dde71: The chart no longer drops out of the Tab order when the focused row is collapsed away or removed: the roving tab stop moves to the nearest visible ancestor, or, for a removed row, to the row now at its position (the first row if focus was outside the chart).
- 30dde71: `scrollToTask()` on a rolled-up summary now scrolls to the bar as painted (its children's span), not to the parent's own dates.
- 30dde71: Shift+click selects the range from the anchor task itself, not from the row position it had when it was clicked (tasks added, removed or collapsed since then shifted the range).

## 0.14.0

### Minor Changes

- fd83748: BREAKING: a finished task (`progress >= 1`) is never critical. It has
  `isCritical: false`, is left out of `criticalTaskIds`, and is not highlighted or labelled
  "critical path" in the chart or in exports. This is on by default and there is no option to turn it off.
  
  - Slack, early/late dates and `projectEnd` are unchanged, so `slackHours` of 0 no longer implies
    `isCritical`. Migration: code that needs the old meaning should test `slackHours <= 1e-6` itself.
  - `criticalTaskIds` can now be empty (every zero-slack task is finished).
  - A mounted chart recomputes and emits `critical-path:computed` when a progress edit (or its
    undo/redo) crosses 100% and changes the set.
  - Summary tasks are judged by their own stored `progress`, not by the progress rolled up from their
    children. A parent drawn at 100% by `rollup` can still be critical.

### Patch Changes

- 6bbce93: SVG renderer: long charts paint each frame faster. Hidden link handles, the live row labels and the
  live grid cells are now hidden with paint properties (`fill`, `fill-opacity`, `stroke-opacity`)
  instead of `opacity`, which created one compositor layer-tree effect per element (at 2000 rows,
  the main-thread time of a keyboard focus move fell by about 16% with the grid and 32% without it, measured in Chromium).
  
  If your own CSS forced the link handles to stay visible with `.fg-task__link-handle { opacity: 1 }`,
  use `fill-opacity: 1; stroke-opacity: 1` instead. Hiding them with `opacity: 0` still works.

## 0.13.5

### Patch Changes

- 5afe5ae: Smaller hardening of import and export:
  
  - CSV export also escapes cells that start with a line feed or a full-width `＝＋－＠`, and formula
    characters that follow a `;` (spreadsheets using `;` as the separator start a new cell there).
  - `importJson` rejects `__proto__` keys in `meta` and non-ISO calendar annotations in dates, and
    reports a non-string `schemaVersion` and very long `meta` keys cleanly.

## 0.13.4

### Patch Changes

- 9e14831: Very large lags or dates centuries apart no longer freeze the page: working-hour arithmetic now skips
  whole weeks instead of walking every day, with identical results.

## 0.13.3

### Patch Changes

- 665ad40: Security fixes for untrusted data:
  
  - A far-future date no longer makes rendering throw (which also left a rejected-looking `importJson`
    applied). The time grid now stops at 20,000 days.
  - `importCsv` applies its limits while splitting the file, so a small hostile file cannot run the
    process out of memory.
  - A control character in a task name no longer produces an unreadable SVG or a failing PNG export.

## 0.13.2

### Patch Changes

- d4c0176: Fix a column resize drag being lost on the SVG chart when it was released before the drag code had
  loaded: the width stayed unchanged and the guide line stayed on screen.

## 0.13.1

### Patch Changes

- 24fe623: Fix the critical path for start-to-start and start-to-finish links (and large leads): a task's late
  finish no longer passes the project end. Before, the task that decided the project end could report
  positive slack and not be marked critical.

## 0.13.0

### Minor Changes

- 271dfad: BREAKING: more input that used to be stored silently now throws, before anything is written.
  
  - `addTask`, `createGantt({ tasks })` and imports throw on: an `id` already in use (`addTask` used
    to replace the task), a `progress` outside `[0, 1]` or not finite, a `duration` that is negative,
    not finite or over 100,000 working hours, and a `parent` chain that leads back to the task.
    An empty `id` throws too.
    Migration: progress is a fraction, not a percentage; use `updateTask` to change an existing task.
  - `updateTask` and `resizeTask` throw on a `duration` over 100,000 hours; `updateTask` also on a
    `parent` that would create a cycle.
  - `linkTasks` and `createGantt({ dependencies })` throw when an end names a task that does not exist
    (the critical path and auto-scheduling already failed on it) and on a `lag` that is not finite or
    over 100,000 hours either way.
  - `linkTasks` and `createGantt({ dependencies })` throw on a dependency `type` other than `FS`,
    `SS`, `FF` or `SF`.
  - `importJson` / `importCsv` throw `IoValidationError` on a `duration` or `lag` over that bound.
  - `addTask`, `updateTask`, `createGantt({ tasks })` and `TaskStore` throw on a dated `constraint`
    whose `date` is missing or does not parse.
  - `createGantt({ calendar })` throws on a time zone, `"HH:MM"` or holiday that does not parse,
    instead of at first use. A calendar with no working time is still accepted, and scheduling over it
    now fails at once rather than after walking a million days.
  - An out-of-range working hour or minute now throws. It used to be clamped, so `"24:00"` was read
    as `23:00`; end a day at `"23:59"` instead.
  
  Still accepted: `end` before `start` (reported by `detectConflicts` as `invalid-span`), a `parent`
  that does not exist, and far-future dates.
  
  Beta: `TaskStore` (`add`, `update`, constructor) applies the same task checks, including dates, and
  `DependencyStore` (`link`) rejects a bad `lag` or `type`. `restore()` still bypasses them.
  
  Some error messages are shorter or different (match on behaviour, not text): among them
  `computeCriticalPath()` on an empty chart, the dependency cycle and duplicate messages, and the
  missing-`Temporal` message.

## 0.12.0

### Minor Changes

- 1dc6a26: BREAKING: input that used to be stored silently now throws, before anything is written.
  
  - `addTask` and `createGantt({ tasks })` throw when a task's `start` or `end` does not parse in the
    calendar's time zone (garbage or empty string, impossible day, `new Date(NaN)`, a number,
    missing). Because the dates are now parsed on insert, both also need `Temporal` to be available
    when there is at least one task. Migration: validate or default dates before passing them in.
  - `updateTask` throws when the patch has a `progress` outside `[0, 1]` or not finite, or a
    `duration` that is negative or not finite (the `setProgress` / `resizeTask` rules). An absent or
    `undefined` key is not checked. Migration: clamp or omit the value.
  - `undo()` / `redo()` throw, changing nothing and keeping the entry, when a date in the entry no
    longer parses (a `Date` object the host mutated after handing it over). They used to write part
    of the entry and lose it.
  
  The messages of two other errors are shorter (invalid `historyLimit`, invalid view mode).
- ff7329f: A mounted chart now recomputes the critical path only after an edit that can change the schedule
  (tasks added, removed or reordered, `start`/`end`/`duration`, dependencies), not after a rename,
  progress or colour change. New `enableCriticalPath?: boolean` option (default `true`): `false`
  stops the chart from computing or highlighting the critical path. `computeCriticalPath()` is
  unaffected.

### Patch Changes

- e9f26ce: Performance: opening and closing a grid cell editor (`withGridEditing`), and moving focus inside a large SVG chart, no
  longer re-scan the whole chart on every style recalculation. The row focus frame was shown by a `:has()` rule on the
  chart wrapper; it is now shown by the renderer's focus listeners. At 2000 rows the editor's open went from about 44 ms
  to about 13 ms and its close from about 21 ms to about 7 ms. No API change. Host CSS that restyles
  `.fg-timeline__focus-row` should use the `--fg-task-focus` / `--fg-task-focus-width` tokens; the frame's visibility is
  now an inline `display` style.

## 0.11.1

### Patch Changes

- 8af0f66: `updateTask`, `moveTask`, `resizeTask` and `duplicateTask` are atomic for every failure that can be known before the write. A write that throws now changes nothing: no store write, no history entry, no revision bump, no event, no `onTaskChange` call.
  
  Before, `updateTask(id, { start: 'not-a-date' })` wrote the bad value and recorded an undo entry, then threw while announcing it. A cascade that threw (`schedulingMode: 'auto'` with a cycle added through `allowCycle`, or the working-calendar iteration guard) left the moved task in place and committed. `duplicateTask` with several sources left the copies built before the one that threw. Now the patch is parsed and the cascade is computed against the task as it will be, and only then is anything written.
  
  A throwing `onTaskChange` hook is unchanged: it runs after the write is announced, so its error is rethrown with the write and its events already committed (a hook is a notification, not a veto; validate before writing, or undo from your own code).
  
  A task whose STORED `start` / `end` does not parse (`addTask` and the `createGantt` config validate nothing, only the importers do) is also covered: `updateTask`, `moveTask`, `resizeTask` and `setProgress` on it throw before any write, even when the patch would repair the bad field. Repair such a task with `removeTask` + `addTask`, or fix the data at the source. Validating dates at `addTask` / `createGantt` is a separate follow-up.
  
  `updateTask` still does not validate numbers: `progress` / `duration` of `NaN` or `Infinity` are the caller's responsibility (`setProgress` and `resizeTask` range-check theirs). This is now stated in its TSDoc.
  
  Behaviour changes: `duplicateTask` throws (`task "x" not found`) for a selected id that no longer resolves, before adding any copy; it used to skip it silently (a stale selection is only reachable by mutating the store through internals); a failed command no longer leaves a partial result (it used to leave the direct write of a cascading move); the `task:moved` / history order of a successful command is identical.

## 0.11.0

### Minor Changes

- 5f31ed6: `withEditHooks` reports grid cells when `withGrid` is composed. Without the grid nothing changes: the payloads, the part names and the bundle of every non-grid composition are as before.
  
  Beta: a double-click, a context menu (right click, the ContextMenu key, Shift+F10, a touch long-press) and F2 / Enter on a grid cell now emit `task:activated` / `task:context-requested` with `part: 'cell'` and `columnId` (the id of the column; custom columns too). This is SVG and Canvas, LTR and RTL. A pointer gesture anywhere in the full row height of a pinned cell counts, not only on its text (SVG resolves the blank part of a cell by its position: the column from x against the column widths, the row from y against the header and row height; Canvas already did). The `name` column keeps its part: a pointer gesture there is `'label'` and carries no `columnId`, and a keyboard gesture from the `name` cell is `'row'`, as before. One difference when you add `withGrid`: the blank part of the pinned label column emits nothing without a grid, and `'label'` with one (the name column is a cell now). The keyboard gesture from a focused cell reports that cell (a column header is not a task gesture and reports nothing). The anchor of a keyboard gesture is still the centre of the focused row. `part: 'cell'` and `columnId` were already in the `@beta` types; the `TaskHitPart` and payload doc comments no longer call them reserved.
  
  Enter on a parent row still toggles it (it is handled before the hooks, as without a grid). When the editing PR lands, Enter and F2 on an editable cell go to its `cell:edit-requested` first; `task:activated` keeps firing for pointer gestures.
  
  `collapseBelow` (a name-only grid in a narrow container) was already complete in the grid PRs; with it, a collapsed grid reports no cells.
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +0 B, kitchen sink +0 B, `+ withRender + withEditHooks` +81 B (soft), `+ withRender + withGrid` +174 B (soft), the everything gate +256 B (38795 -> 39051), inside the 41.5 KiB limit, which is therefore not raised.
- 2ce7541: New opt-in mixin `withGridEditing` on the subpath `@fluxgantt/core/grid-editing`: inline cell editors for the grid. Apply it after `withGrid` (it throws otherwise). Nothing changes for a chart that does not compose it: the bundle of every other composition is as before, and the editor code is a lazy chunk fetched when a cell first takes focus or is first edited.
  
  Beta: `withGridEditing(instance, { isEditable?, beforeCommit?, activate?, commitOnBlur? })` adds `startCellEdit(taskId, columnId)`, `cancelCellEdit()` and `isEditingCell()`, and the event `cell:edit-requested` (`@beta`, cancellable: `preventDefault()` opens your own editor instead). Enter on a focused cell, F2 (on a row it edits the name cell), and a double-click or double-tap on a pinned cell open the editor; Enter or Tab commits, Escape cancels, and blur commits a valid value (an invalid one is discarded and announced). Editors: `name` is text, `start` and `end` are native date fields, `duration` is a decimal in the column's unit (a text field with a numeric keyboard, not `type=number`), `progress` is a percent. A custom column opts in with `editor: { type: 'text' | 'number' | 'date', commit(input, task, ctx), maxLength?, min?, max?, initial? }`; its `commit` may return only `name`, `start`, `end`, `duration` and `progress` (each validated like the built-in editor of that field; any other key, such as `meta`, `color` or `parent`, is rejected and nothing is written, so build editors for other fields on `cell:edit-requested`), and a built-in column can opt out with `editor: false`. A summary's rolled-up cells, a milestone's end and duration, and every cell of a `readOnly` chart are not editable, and `cell:edit-requested` does not fire for them.
  
  Each edit is ONE store write (`updateTask`, `resizeTask` or `setProgress`): one undo entry and one `task:updated`, with the auto-scheduling cascade grouped into it. A start date keeps the bar's working duration (weekends, holidays, lunch windows and DST in the calendar's zone) and snaps forward to a working day; an end date snaps back to one and must stay after the start; a value that changes nothing writes nothing. Validation is inline: an invalid value sets `aria-invalid` and shows its message in a `role="alert"` element, and the editor stays open on Enter. The input is named by the new `messages.gridEditLabel`, the messages come from `messages.gridEditError`, and results are announced through the live region `withInteraction` owns, as the new `GanttAnnouncement` kinds `cell-edited` and `cell-edit-failed` (silent without `withInteraction`; focus returning to the cell makes the screen reader read the new value). User text reaches the DOM only as text, is length-checked, stripped of control and bidi characters and parsed before it is written, and a custom `commit` result cannot overwrite `id`, the timestamps or the prototype.
  
  Keyboard behaviour: when `withGridEditing` is composed, Enter, F2 and a double-click or double-tap on an editable cell open the editor INSTEAD of `keyboard-nav`'s collapse toggle and `withEditHooks`' `task:activated`; on a cell that is not editable (and in charts without the mixin) all of them behave exactly as before. Moving to another window or tab commits the open editor, as a blur does (`commitOnBlur: false` discards it). The editor lives outside every row element. A column resize, `collapseBelow` or `setGridColumns` repaint, removing the edited task and an import close the editor without a write. WCAG 2.1.1 (keyboard) and 3.3.1 (error identification); a cell gets `aria-readonly="true"` when it takes focus and is not editable.
  
  Limits: no type-to-edit, no range copy and paste, no select or user-picker editors (build those on `cell:edit-requested`). The first key after a cell takes focus may act a moment late while the editor chunk loads. On Canvas, opening an editor from a focused cell and closing it again no longer repaint the chart (the renderer treats focus handed to the editor host as staying in the grid and skips a focus paint that shows nothing new). `updateTask` writes a patch and records its history entry before it validates dates and emits, so a write can throw after it landed; the editor then undoes exactly that one entry (and says it is saved, not "not saved", if it cannot). A `startCellEdit` call made inside a command (for example from a listener) opens the editor a microtask later, after the host's veto is known. The duration editor accepts up to ten years (3650 days, or 87600 hours) and a name up to 500 characters (the core import cap).
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +0 B, kitchen sink +0 B, `+ withRender + withGrid` +156 B (soft, the editor option and the grid seam), the everything gate +1027 B (39051 -> 40078, now composing `withGridEditing`), inside the 41.5 KiB limit, which is not raised. The editor chunk (`grid-editing/editing-ui`, lazy) is in no budget. The new soft fixture `+ withRender + withInteraction + withGrid + withGridEditing` is 29336 B.

## 0.10.0

### Minor Changes

- e51f0ec: Grid column resize, for both the SVG and the Canvas renderer.
  
  Beta: `GridCapability.resizeGridColumn(id, width)` sets one column's width (rounded, clamped to its `[minWidth, maxWidth]`) with one repaint and one `column:resized` event, and returns whether anything changed. It works headless, is not gated by `readOnly` (widths are view state) and returns false for an unknown id, a non-finite width, an unchanged width, or when `GridOptions.resizable` is false. Beta: `GridOptions.resizable` (default true); `false` freezes the widths: no drag handles and no header keyboard mode. A column whose `minWidth` equals its `maxWidth` has no handle. Beta: the `column:resized` event and its `ColumnResizedPayload` (`{ columnId, width, widths }`, `widths` maps every configured column to its px width). The library never persists widths: save them from the event and pass them back as `width` in `columns`. Beta: `GanttAnnouncement` gains the `'column-resized'` kind (`columnId`, `header`, `width`, `locale`); a host `messages.announce` switch should keep a `default` branch.
  
  Pointer: drag the divider at the end of a column header (an 8 px hot zone, 16 px on a coarse pointer); a guide line follows the pointer, the width commits once on release, Escape cancels, a repaint during the drag does not disturb it, and the gesture never reaches selection, drag or edit hooks. The drag grows "toward the chart", so it flips under RTL. On Canvas the drag starts from the header band of the pinned label canvas, and the resize cursor shows with `withInteraction` composed.
  
  Keyboard (WCAG 2.1.1): the chart stays ONE Tab stop (the active row, as before). ArrowUp on the first row enters the column headers (the start of the grid's header mode); Left/Right/Home/End move between them (logical under RTL), Alt+Left/Right resizes the focused column by 16 px (Alt+Shift 2 px; "toward the chart grows", so Alt+Left under RTL), and ArrowDown or Escape returns to the rows. The focused header gets a 2 px frame in both renderers, keeps focus across a repaint, and the new width is announced through the polite live region when `withInteraction` is composed (silent otherwise). Alt+Arrow on a task row still moves and resizes the task. Full cell navigation is a later PR. WCAG 2.2 SC 2.5.7 asks for a single-pointer alternative to dragging: the keyboard path does not provide one, so a host that needs it wires its own control (a column menu with "wider" and "narrower") to `resizeGridColumn()`.
  
  Known limits: the sum of the widths is not bounded by the container (a grid can be widened over the timeline; drag or Alt+Left back), and the drag's guide line is `position: fixed`, so inside a host ancestor with `transform`, `filter` or `contain: paint` it is drawn offset (the committed width is unaffected).
  
  Canvas renderer (lazy chunk): a focused column header now survives the hidden accessibility layer's rebuild instead of handing focus to the row, and `CanvasGridPainter.paintHeader` (internal) draws its frame.
  
  Docs wording: the keyboard move/resize of tasks (#126) is WCAG 2.1.1 Keyboard, not a 2.5.7 single-pointer alternative; comments and the README now say so.
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +0 B, kitchen sink +0 B; `+ withRender + withGrid` +1372 B (soft) and the everything gate +1234 B, re-based from 40.25 to 41.5 KiB under the build-out window recorded in CLAUDE.md. The drag, the header key actions and the focus frame are a lazy chunk (`grid/resize-ui`, 1664 B gzip) fetched on first use.
- 364b1a9: Grid keyboard cell navigation, after the APG treegrid pattern, for both the SVG and the Canvas renderer. It exists only when `withGrid` is composed: without it every key behaves exactly as before.
  
  Beta: the chart stays ONE Tab stop (the active row) and gains three modes. ROW mode (a row has focus): Right on a collapsed parent expands it; Right on an expanded parent or a leaf enters the first cell; Left on an expanded parent collapses it; Left on a collapsed parent or a leaf moves to the parent row and selects it (on a top-level leaf nothing happens; the key is still claimed, like Right, so the container does not scroll sideways); Ctrl/Cmd+Home and Ctrl/Cmd+End go to the first and last row. CELL mode (a `gridcell` has focus): Left/Right/Home/End move between the cells of the row (clamped, no wrap), Up/Down/PageUp/PageDown/Ctrl+Home/Ctrl+End move between rows and keep the column, Escape or Left from the first cell returns to the row, and Up on the first row goes to that column's header. HEADER mode (from G3): Left/Right/Home/End between the headers, Alt+Left/Right resizes, Down returns to the cell the header was entered from (or to the first row when it was entered from the row), Escape to the row. Left and Right swap under RTL (the physical key order flips, the logical meaning does not). A cell is script-focusable only (`tabindex="-1"`), and Tab or Shift+Tab from a cell or a header first puts the focus on the roving row and then runs the default, so the chart is one Tab stop in both directions.
  
  Everything else is deliberately NOT claimed and reaches `keyboard-nav` exactly as from a row, also from a focused cell: Alt+Arrow and Alt+Shift+Arrow (move and resize the task) and Alt+Enter (link), Space, Delete/Backspace (still deletes the selected tasks, NOT "clear cell"), `g`/`G`, Shift+Arrow, Enter (a parent still toggles), F2, undo/redo/duplicate/zoom. Enter and F2 are reserved for the editing PR. A key during IME composition, typed in an `input`, `textarea`, `select` or `contenteditable` inside the chart, with Ctrl/Cmd or Shift where the grid does not own the combination, or already default-prevented by an earlier handler, is ignored. Which keys the grid claims is decided synchronously; the actions run from a lazy chunk (the same one as the column resize code), so the very first key may act a moment late. Claimed keys that arrive before it loads are applied in order, each re-checked against where focus is by then (a key the new mode would not claim is dropped); unclaimed keys still act at once. If the chunk cannot be fetched (warned once, retried on the next focus) the claimed keys do nothing. Ctrl+Home/End are forwarded to `keyboard-nav` as an untrusted bare Home/End that stops at the chart container, so host document listeners never see it. A host that bound its own bare Left/Right/Ctrl+Home/Ctrl+End on the chart sees the grid claim them in the capture phase when `withGrid` is composed.
  
  Focus: the focused cell shows a 2 px ring inset in the cell next to the row's focus frame (SVG: one sticky element in the chart layer, created only while a cell has focus; Canvas: painted on the label canvas), in the token colour (`Highlight` in forced colors on the SVG ring and the row frame; the Canvas ring is not forced-colors aware, as the G3 header frame). The SVG ring is drawn under the pinned date axis, so it never covers it. Focus survives a repaint (a host `updateTask`, a zoom, a selection change): the SVG chart puts it back on the cell, the Canvas renderer re-focuses the same cell after rebuilding its accessibility layer. Each cell is a real `gridcell` with `aria-colindex`, so a screen reader announces the row, the column header and the value; no container carries an `aria-label`, and the bar keeps its accessible name.
  
  Beta: `GridOptions.resizable: false` no longer takes the header keyboard mode with it. The headers stay script-focusable and navigable (ArrowUp from the first row, Left/Right/Home/End); only the resizing (drag handles, Alt+Left/Right, `resizeGridColumn`) is off. The doc comment on `resizable` says so. WCAG: keyboard access is 2.1.1 (Keyboard); this PR makes no 2.5.7 claim.
  
  Canvas renderer (lazy chunk, `CanvasGridPainter` is internal): a focused cell survives the hidden accessibility layer's rebuild instead of handing focus to the row, the bar ring is not painted while a cell has focus, and `paintCell` draws the ring.
  
  Known limits: Alt+Left/Right still moves the task from a cell (that is the point), so moving across cells is Left/Right only. On Canvas, a cell focused by assistive technology on a row other than the roving row is restored on the roving row. Without `withInteraction`, Left to the parent focuses the parent row directly. Type-to-edit and editing are a later PR.
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +0 B, kitchen sink +0 B, `+ withRender + withGrid` +192 B (soft) and the everything gate +164 B (38631 -> 38795), inside the 41.5 KiB limit, which is therefore not raised. The key actions, the cell ring and the Canvas ring are lazy (the `grid/resize-ui` chunk grows from about 1.7 KiB to 2.5 KiB gzip, fetched on first use; `grid/canvas-grid` grows with `paintCell`).

## 0.9.0

### Minor Changes

- 88f4e8c: Seams for the upcoming grid-columns mixins; no visible change on its own.
  
  Beta: `SvgRendererHandle.paintHooks` and `SvgRendererOptions.paintHooks` (a list of `PaintHook` consumers, called with a `PaintEvent`) replace the single `SvgRendererOptions.onPaint` option, which is removed. Pass the array to `createSvgRenderer` and hooks see the first paint. After a full render a hook receives the chart svg and the three pinned layers; after a selection or focus row patch it receives the svg and the rebuilt rows (`PaintEvent.rows`). Hooks run in order over a copy of the list and a throwing hook is reported with `console.error` without stopping the others. `withRtl` registers through it and always runs last, so content other hooks add is mirrored too. If you passed `onPaint` to `createSvgRenderer` yourself, pass a hook in `paintHooks` instead.
  
  Beta: `InteractiveRendererHandle.fixedLabelWidth` (when set, `withResponsive` stops writing the label-column width; `getLabelColumnWidth()` then reports the painted width), an optional `columnId` on `hitTestRow` results, and an optional `columnId` (`@beta`) on the `task:activated` / `task:context-requested` payloads.
  
  Stable, additive: `'cell'` is a new member of the `@public` union `TaskHitPart`. It appears only in output positions (event payloads), which STABILITY.md allows in a minor; nothing reports it yet. Hosts with an exhaustive `switch` or `Record<TaskHitPart, ...>` need a `default` branch (STABILITY.md now lists `TaskHitPart` among the output unions to handle).
  
  Fix: after `unmount()` and `mount()`, `withResponsive`'s `getLabelColumnWidth()` reports the width the new mount painted (it kept the previous mount's value).
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +94 B, kitchen sink +103 B. A fourth hard size gate (everything composed, 35.5 KiB) is added to CI.
- 8199489: Grid columns: the new `@fluxgantt/core/grid` subpath adds `withGrid(gantt, { columns?, collapseBelow?, durationUnit? })`, which turns the pinned label column of the SVG chart into configurable columns.
  
  Beta: `withGrid` and everything exported from `@fluxgantt/core/grid` (`GridOptions`, `GridCapability`, `GridColumn`, `GridColumnInput`, `BuiltInColumn`, `CustomColumn`, `GridCellContext`, `ColumnId`, `toColumnId`, `DEFAULT_GRID_COLUMNS`, `MAX_COLUMN_COUNT`). Built-in columns are `name` (the task tree, always first), `start`, `end`, `duration` and `progress`; custom columns take an `id` (`^[A-Za-z0-9_-]{1,64}$`), a `header` and a `value()` (and optionally `format()`). At most 24 columns; invalid definitions throw a `RangeError` and change nothing. `getGridColumns()` and `setGridColumns()` read and replace the columns (one repaint), and `exportGridCsv()` returns a one-way, formula-escaped CSV report of what the grid shows (it needs no DOM). `collapseBelow` (default 480 px, 0 disables) shows only the `name` column in a narrow container.
  
  What it does to the chart: the pinned column's width becomes the sum of the column widths (the viewport, RTL, zoom-anchor and PNG-export code already key on that one number), a header row is added, long text is cut with an ellipsis (the full text stays in the accessible name and a `<title>`), and SVG/PNG exports always include the grid. The chart svg gains `aria-colcount`, a real `columnheader` row and `gridcell`s with `aria-colindex`, and its rows' `aria-rowindex` shifts by one for the header; the pinned layers stay `aria-hidden` clones. Cell text from `value()` and `format()` is untrusted: it is capped at 1000 characters, written as text only, and an exception thrown by either is contained (the cell is blank). The duration column reads one shared working-hours meter per data revision (no per-row calendar walk) and every cell text is memoized per revision. The duration cell shows an AUTHORED `task.duration` (or a summary's rolled-up duration) when there is one, as the critical path reads it, so it can disagree with the bar if a host's `duration` disagrees with its dates; spans far from the bulk of the plan are measured one by one and a bad date blanks only its own cell. Known cost: with `config.rollup` set the provider runs twice per data revision (renderer and grid); the grid does not alter the host's config. With the grid composed, the chart's text is pinned to 12px system-ui so the width estimate holds (a host CSS rule on the row labels can invalidate it and let text spill into the next column). Applying `withGrid` twice to one instance throws. `collapseBelow` hides the other columns for assistive technology too, and repaints on an animation frame. Without `withGrid` nothing changes, and keyboard behaviour is unchanged either way (cell navigation is a later PR).
  
  Limits of this release: the grid paints on the SVG renderer only (a chart above 2000 tasks mounts on Canvas and logs a warning instead of painting columns), and a mount paints twice (once at the default label width, then at the grid's). Column resizing and inline cell editing are not included.
  
  Additive type: `GanttMessages.gridColumnLabel` (the columnheader's accessible name). Announcement kinds and edit messages for resizing and editing land with the PRs that emit them.
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +0 B, kitchen sink +2 B; the new soft fixture `+ withRender + withGrid` is 20555 B (over its 20 KiB reference; soft, warning only). The fourth hard gate (everything composed, now including the grid) is re-based from 35.5 to 40.25 KiB under the build-out window recorded in CLAUDE.md.
- 2233a76: Grid columns on the Canvas renderer: `withGrid()` now paints in Canvas mode (a project above 2000 tasks) instead of logging a warning and showing no grid.
  
  Beta: `@fluxgantt/core/grid` (`@beta`) now paints on Canvas. On a Canvas mount the grid is painted on the pinned label canvas (the header band in its corner, the sub-column cells and the column dividers), cut with the same ellipsis estimate as the SVG grid, so a cell reads the same in both renderers and in every export. The painter is a separate lazy chunk (`grid/canvas-grid`, about 1.4 KiB gzip) fetched on the first Canvas mount; until it arrives the chart shows the plain label column. `collapseBelow`, `durationUnit`, `setGridColumns()` and RTL (the grid at the right edge, the column order and each cell's logical alignment mirrored) behave as on SVG. The "paints on the SVG renderer only" warning is removed.
  
  Accessibility (Canvas): the hidden a11y layer now carries the treegrid structure of the SVG chart: `aria-colcount`, a `columnheader` row at `aria-rowindex` 1, real `gridcell`s with `aria-colindex` and `data-column-id`, and data rows at `aria-rowindex` = row + 2 (`aria-rowcount` includes the header). The name cell keeps no `aria-label`, so the bar's own accessible name (dates, progress, "critical path", "selected") is never replaced, even when the painted name is cut; the layer always holds the full text. Without `withGrid` the layer is unchanged.
  
  Hit testing: the Canvas `hitTestRow` result reports `columnId` for a pointer in the pinned zone (the `name` column included), and never reports a toggle hit past the name column. A click on a cell selects the row exactly like a click on its label.
  
  Exports: Canvas `exportPng()` paints the header, the cells and the dividers; Canvas `exportSvg()` (a throwaway SVG renderer) and `exportGridCsv()` include the grid, with no DOM requirement for the CSV.
  
  Internal and unexported: `CanvasGridPainter` (the renderer's grid option) gains `colCount`, `nameText`, `appendHeader` and a `height` argument on `paintHeader`; `paintRows` and `paintRowLabels` take an optional painter. No package entry exports them.
  
  Bundle cost (gzip): hello world +0 B, `+ withRender + withInteraction` +0 B, kitchen sink +0 B; `+ withRender + withGrid` +84 B (20639, a soft warning against its 20 KiB reference) and the everything gate +123 B (37397; its limit stays 40.25 KiB under the same formula). The Canvas renderer chunk grows by about 211 B gzip and a Canvas chart with the grid downloads about 1.5 KiB gzip more than one without.

### Patch Changes

- 5440bf3: Keyboard focus is now visible when the focused task's bar is off screen or under the pinned label column (WCAG 2.4.7, 2.4.11). The focused row gets a 2 px frame across the chart and the pinned label column, in both the SVG and Canvas renderers; exported SVG and PNG are unchanged. The SVG frame also follows DOM focus that moves without a render (a screen-reader cursor, a host `.focus()` call).
  
  Visible colour change, an accessibility fix approved by the project lead (spec section 8.2 updated): the default `--fg-task-focus` is darker (`#0369a1`, was `#0ea5e9`, 2.8:1 on white) and the dark theme sets its own (`#38bdf8`) so the focus indicator reaches 3:1 on both grounds. A host stylesheet override of `--fg-task-focus` still wins in the light theme. Under `withTheme` dark or auto the theme writes `--fg-task-focus` inline on the container, as it does for the other dark tokens, so a host override is replaced while dark is active (inline values on the container are restored when light is applied again).
  
  Notes: the frame needs CSS `:has()` (Chrome 105, Safari 15.4, Firefox 121); older browsers keep the bar ring only. In SVG the frame's stroke is capped at 2 px (a larger `--fg-task-focus-width` still widens the bar ring; the frame stays inside its row). In SVG under forced colors the ring and the frame use the system `Highlight` colour and the pinned column takes the forced `Canvas` ground. Canvas mode under forced colors keeps its token colors (the bitmap is not recoloured by the browser): a documented limitation.

## 0.8.0

### Minor Changes

- 6d5b1a1: Tier the public API with TSDoc release tags (see `STABILITY.md`). No runtime change: every bundle fixture is byte-identical.
  
  Beta: these 61 symbols are now `@beta` and may change or be removed in any minor release without a deprecation window.
  
  - `@fluxgantt/core`: `signal`, `computed`, `effect`, `batch`, `untracked`, `ReadonlySignal`, `TaskStore`, `DependencyStore`, `LinkOptions`, `normalizeDate`, `computeCascade`, `CascadeResult`, `CascadeShift`, `ComputeCriticalPathOptions`, `ConstraintResolver`, `ConstraintResolverContext`, `toResourceId`, `toBaselineId`, `toProjectId`, `ResourceId`, `BaselineId`, `ProjectId`, `ResourceAssignment`, `TaskConstraint`, `GanttAnnouncement` (and the `GanttMessages.announce` member that takes it).
  - `@fluxgantt/core/io`: `escapeCsvValue`.
  - `@fluxgantt/core/render`: `createSvgRenderer`, `createTimeScale`, `deriveTimeRange`, `layoutRows`, `layoutTaskBar`, `layoutDependencyPath`, `computeGridColumns`, `anchorOf`, `validateTaskColor`, `ROW_HEIGHT`, `SvgRendererInput`, `SvgRendererOptions`, `SvgRendererHandle`, `BarHit`, `BarZone`, `InteractiveRendererHandle`, `TimeRange`, `TimeScale`, `RowLayout`, `TaskBarLayout`, `DependencyPathLayout`, `GridColumn`.
  - `@fluxgantt/core/interaction`: `enableDragMove`, `enableDragResize`, `enableDragCreateDep`, `enableClickSelect`, `enableKeyboardNav`, `enableWheelZoom` and their option/handle types `DragMoveOptions`, `DragResizeOptions`, `DragCreateDepOptions`, `SelectionOptions`, `KeyboardNavOptions`, `KeyboardNavHandle`, `WheelZoomOptions`.
  
  Deprecated: these 7 symbols were exported by accident. They still work, are also `@beta`, and will stop being exported no earlier than 2 minor releases and 30 days after this release.
  
  - `Signal` (class, from `@fluxgantt/core`): annotate with the `ReadonlySignal` type instead; a type-only export will remain.
  - `SelectionStore` (from `@fluxgantt/core`): use `GanttInstance.select()` / `getSelection()`.
  - `CollapseStore` (from `@fluxgantt/core`): use `GanttInstance.toggleCollapse()` / `isCollapsed()`.
  - `ARROWHEAD_MARKER_ID`, `LABEL_COLUMN_WIDTH`, `PIXELS_PER_DAY`, `MAX_GRID_COLUMNS` (from `@fluxgantt/core/render`): no replacement.
  
  Also deprecated at member level: `TaskStore.restore()` and `DependencyStore.restore()` (history replay only: they bypass validation and events; no replacement).
  
  `TaskStore` and `DependencyStore` are `@beta`, not deprecated. Public declarations that reference a `@beta` type (`Task.constraint`, `Task.resources`, `computeCriticalPath`'s options) are recorded as `ae-incompatible-release-tags` warnings in `core.api.md`.
- 62c4efc: Add the `task:updated` event: a bus-level catch-all that fires once per write that changed at least one task field, with the payload `{ taskId, task, prev, changed, source? }`.
  
  Beta: `task:updated`, `TaskUpdatedPayload` and `TaskField` are experimental and may change in any minor release.
  
  - Fires for `updateTask`, `moveTask`, `resizeTask`, `setProgress`, every auto-schedule cascade shift, and undo/redo of an update (`source` is then `'undo'` or `'redo'`). It fires after the write's specific `task:moved` / `task:resized` / `task:progressed` events and after `onTaskChange`, so one write can deliver both a specific event and `task:updated`; subscribe to one kind, not both.
  - `task` and `prev` are write-time snapshots: do not mutate them, and read `getTask(taskId)` when persisting. `changed` is a set (order unspecified). A shape-only change (a string replaced by an equal-instant `ZonedDateTime`) emits nothing.
  - A write or `undo()`/`redo()` made from inside a listener or `onTaskChange` starts a nested command whose events arrive before the rest of the outer command's events. Undo-to-reject is unsupported; validate before writing, or defer with `queueMicrotask`.
  - Never fires for add, remove, import or dependency operations, and not for a no-op patch (`onTaskChange` still does).
  - `start` / `end` compare by instant; every other field compares with `Object.is` (a deep-equal replacement object counts as changed); `updatedAt` is ignored.
  - Hosts that keep an exhaustive `Record<GanttEventName, ...>` must add the new key.
  
  Behaviour fix (visible): `updateTask(id, patch)` no longer lets a patch overwrite `createdAt` (`id` and `updatedAt` were already forced). Passing a whole `Task` as the patch used to replace `createdAt` with the patch's value; it now keeps the original. Only hosts that relied on rewriting `createdAt` through `updateTask` are affected.

## 0.7.1

### Patch Changes

- 01cfd73: Performance and security (DoS): `DependencyStore` keeps from/to pair indices. Loading dependencies is now
  linear (`createGantt({ dependencies })` and `importJson`/`importCsv` staging use one bulk `linkAll`: a
  self-link and duplicate check in one pass, then a single Kahn cycle check), where it used to be quadratic
  (4x the edges cost 16x the work). `MAX_DEPENDENCY_COUNT` stays at 100,000, and importing a worst-case
  100,000-edge / 50,000-task file now spends under half a second in the dependency store. `hasCycle()` is
  iterative (a 100,000-edge chain no longer throws `RangeError`), and `of()`, `predecessors()`, `successors()`,
  `unlink()` and `removeForTask()` no longer scan every dependency. Event and result order is unchanged.
  
  Error text: for input that is invalid in more than one way, the error class is still `DependencyLinkError`
  but the message can name a different edge than the old edge-by-edge loader did (a self-link or duplicate
  anywhere in the list is reported before a cycle). A cycle error always names an edge that lies on a real
  cycle (the last such input edge, which is the one the old loader rejected). A constructor `dependencies` list
  to `createGantt` that repeats the same `from`/`to` pair still throws, as before. The raw
  `new DependencyStore(initial)` constructor and `restore()` keep duplicate pairs exactly as before.
  
  Indices: `getTask()` / `getDependencies()` return the stored objects, and the stores now index
  `task.parent` and `dependency.from` / `to`. Do not mutate those fields in place; use `updateTask`, or
  `unlinkTasks` + `linkTasks`. `DependencyStore.unlink()` now returns the removed dependency (or `undefined`).
  `DependencyStore.linkAll` and `TaskStore.subtree` are new and marked `@internal`. Costs about 0.25 KiB gzip.
- 2306ca7: `homepage` and docs links now point to https://fluxgantt.thai-pc.com.
- ce96e51: Fix TypeScript types for CommonJS consumers. Every entry point shared one `.d.ts` for both the `import` and `require` conditions, so a `node16`/`nodenext` project compiling to CJS saw the ESM declarations of a CJS file ("masquerading as ESM"). The `exports` map now nests `types` per condition: `.d.ts` for `import`, the already-emitted `.d.cts` for `require`. No runtime change.
  
  Heads-up for projects that mix `.cts` and `.mts` files under `nodenext`: the `require` and `import` conditions now resolve to separate declaration files, so classes such as `TaskStore`, `DependencyStore`, `SelectionStore`, `CollapseStore`, `CyclicDependencyError` and `IoValidationError` are distinct types across that boundary at compile time. At runtime they were already two distinct classes (`instanceof` fails across formats); the types now say so. Interfaces such as `GanttInstance` are unaffected.
- 01cfd73: Performance and stack safety: `TaskStore` keeps a parent to children index. `children()` is no longer a scan
  of every task (global insertion order is preserved, so `task:removed` and history order are unchanged),
  `collapseAll()` is no longer quadratic, and removing a task with descendants is iterative with a single
  revision bump, so a very deep parent chain no longer overflows the stack. Costs about 0.2 KiB gzip.
- ce96e51: `VERSION` is now typed `string` instead of the literal release type (for example `'0.7.0'`). The literal changed on every release and would have made the published type declarations churn; nothing can usefully depend on it.

## 0.7.0

### Minor Changes

- 5b7bed3: Keyboard alternatives to dragging (WCAG 2.2 SC 2.5.7), all acting on the focused row and off under
  `readOnly`: Alt+ArrowLeft/Right moves the task one calendar day, Alt+Shift+ArrowLeft/Right moves its
  end one day (resize), and Shift+ArrowUp/Down to a target row then Alt+Enter links the range anchor to
  the focused row. Left/right are logical under `withRtl`. Previously unbound keys; `preventDefault()` is
  called on Alt+Arrow so the browser does not navigate Back. Adds optional `onShift` and `onLink` to
  `KeyboardNavOptions`.
  
  Results are announced through a polite live region created by `withInteraction` (moved, resized,
  cannot move/resize, linked, link not created with a reason); reword them with the new
  `messages.announce` (`GanttAnnouncement`, new kinds may be added). A keyboard resize steps past
  weekends and holidays, measured against the painted span. A resize commit is skipped only when it would
  write nothing (same resolved end and duration), and a drag-resize now restores its preview bar when
  the commit is skipped. Windows note: Alt+Shift can switch keyboard layouts.
  Holding a key auto-repeats and every step is its own undo entry, so the history limit applies.
- d1d9d43: One batched command path for every mutation. `addTask`, `updateTask`, `moveTask`, `resizeTask`,
  `removeTask`, `linkTasks`, `unlinkTasks`, `setProgress`, `duplicateTask`, Delete on a selection,
  `undo`/`redo`, imports and collapse/expand now commit all of their writes inside one signal batch,
  so a mounted chart repaints (and recomputes the critical path) ONCE per mutation instead of once
  per internal write: a 50-task cascade went from 50 effect runs to 1, removing a 100-descendant
  subtree from about 200 to 1. A subtree removal no longer paints (or `console.warn`s about) the
  transient states where a task is gone but its dependencies are not.
  
  Event timing (the one observable change): event names, payloads and relative order are unchanged,
  but listeners and `onTaskChange` now run AFTER the whole mutation has committed and the chart has
  repainted, so they observe the final state of a multi-step mutation (for example `task:moved` for
  the mover already sees the cascaded successors). `critical-path:computed` fires at most once per
  mutation, before that mutation's other events, with the final set. If `onTaskChange` throws, the
  remaining events still fire and the first error is rethrown afterwards (before, the throw aborted
  the rest of the mutation part-way).
  
  An import over a mounted chart now emits `critical-path:computed` BEFORE `selection:changed`,
  `history:changed` and `data:imported` (the repaint happens first, then the queued events); the
  relative order of those three is unchanged.
  
  Error precedence: if the mutation itself throws (for example a cascade `CyclicDependencyError`),
  that error is what the caller sees; a throwing `onTaskChange` or effect raised alongside it is
  logged with `console.error` instead of replacing it.
  
  `signals`: a throwing effect no longer drops the other pending effects of the same flush; they all
  run and the first error is rethrown.

## 0.6.0

### Minor Changes

- 62ec467: In Canvas mode (>= 2000 tasks) the label column and the top-left corner now stay pinned on horizontal scroll, like SVG. Visible and structural changes:
  
  - A new internal `canvas.fg-timeline-canvas-labels` element (`aria-hidden`, `pointer-events: none`, `position: sticky`) is added after the chart canvas, so `container > canvas` selectors match more than one element: use `.fg-timeline-canvas`. The chart canvas is now `display: block` (the inline descender gap under it is gone, so `scrollHeight` is a few px smaller). `pointerEventTarget` is still the chart canvas.
  - A name wider than `labelColumnWidth` is cut at the column edge on screen instead of spilling over the grid and bars (exports keep the full name). The column ground is `var(--fg-bg, #fff)`: set `--fg-bg` on a non-white page.
  - Pointer hits on the pinned column act on the label (`part: 'label'`, toggle, selection), never on a bar underneath, a drag cannot start there and a link cannot be dropped there (a bar moved or resized by a drag that ends over the column still commits by its delta, as in SVG). The zone is the label canvas's own box, so a padded container is handled. `getRowAnchor` (keyboard context-menu requests) anchors on the pinned column.
  - Horizontal scrolling no longer repaints the chart: only vertical scroll, resize and option changes do. Cheaper per scroll frame.
  - Horizontal `scrollToTask`/`scrollToDate` numerics for Canvas shift by the label width: the bar now parks right of the column, not under it (the same as SVG).
  - In RTL the column pins to the visual right. WebKit does not pin sticky elements inside an RTL scroll container, so there it follows scroll about one frame late.
  - No API, option or event change; exports are unchanged.
  - A Canvas click on a row's collapse toggle now only collapses/expands: it no longer also fires `selection:changed` (SVG already behaved so).
- 941bc00: Keyboard navigation: Home / End jump to the first / last row, PageUp / PageDown move a page of rows,
  and `g` scrolls the focused row's bar into view horizontally (requires `withViewport`; honors the
  pinned label column, RTL, milestones and reduced motion). ArrowUp / ArrowDown intentionally keep
  scrolling vertically only, so scrubbing rows never moves the timeline sideways. Adds an optional
  `onReveal` to `KeyboardNavOptions`; return `true` from it to mark the key handled (the key is then
  `preventDefault()`ed).

### Patch Changes

- 2a87076: Fix: editing a task on a long date range no longer stalls the chart. The critical-path slack loop walked every day between each task's early and late start, so one `updateTask` on 2000 tasks over a 520-working-day window cost about 8 s of CPU on a quiet machine. Slack now reads from one shared working-hours table, and the same edit costs about 0.7 s (about 12x less). Two smaller causes of the same cost are fixed too: date-only strings such as `'2026-03-02'` no longer go through a thrown-and-caught `Instant.from` on every normalization, and the aria-label date cache no longer clears mid-paint on ranges with more than 512 distinct dates (the cap is now 4096, and the cache is emptied when the last chart is destroyed).
  
  Results match the previous per-pair day walk for every input CPM and `differenceInWorkingHours` produce, including DST, holidays and ZonedDateTimes in another zone or calendar. One historical edge differs for a table built wider than the reading: a day a zone skipped entirely (Pacific/Apia, 2011-12-30). No API, option or event change.
- c4d4d6a: Docs: the README bundle-size table now shows current figures and states that they exclude the Temporal polyfill (about 45.8 KiB gzip, needed where Temporal is not native, e.g. Node 22/24).
- 0109f02: SVG charts at 2000 tasks no longer repaint the whole chart when only the selection or the keyboard focus changes. `select()`, a click, Shift+Arrow and ArrowUp/ArrowDown now rebuild just the rows whose selection or roving-tabindex state changed (one to four rows) instead of ~16k SVG nodes plus the pinned header and label-column clones. Zoom, density, collapse, `updateTask` and data changes still repaint once; `selectAll()` / `deselect()` rebuild every row but skip the rest of the chart.
  
  - `SvgRendererInput` gains an optional `rev` data-revision token. Equal tokens across two `update()` calls assert that tasks, dependencies, critical path, calendar, collapsed ids and rollup are unchanged, which allows the row patch. Omitted, every `update()` is a full render exactly as before. `withRender()` supplies it; `refresh()` still recomputes and repaints everything.
  - Behaviour to know: because a selection change no longer repaints everything, mutating a task object in place (`gantt.getTasks()[i].name = ...`) or the clock crossing local midnight (the today wash and rule) now shows only after the next full render. Call `gantt.refresh()` after an in-place mutation; data edits through `updateTask()` etc., zoom and collapse are unaffected.
  - `SvgRendererOptions.onPaint` is now also called after a row patch, with the chart svg only. It must be idempotent and cheap. `withRtl()` (the only in-repo user) re-mirrors the rebuilt rows; `mirrorSvg()` is now incrementally idempotent.
  - Output is byte-identical to a full render (property-tested over random operation sequences, LTR and RTL). Not repeated on a patch: the clock read for the today wash (stale across local midnight until the next full render) and the "end before start" `console.warn`.
  - Bytes were found elsewhere first (row builder as a closure, single-caller builders inlined, `append(string)` instead of `createTextNode`, shorter diagnostics); see the table in CLAUDE.md golden rule 5. No limit changed.
  
  Timings (2000 SVG tasks, p50 of fresh pages to two animation frames, ms, dev machine, before -> after):
  
  | | Chromium | Firefox | WebKit |
  |---|---|---|---|
  | `select(id)` | 1102 -> 38 | 3592 -> 23 | 3034 -> 24 |
  | ArrowDown | 1670 -> 53 | 1703 -> 33 | 1234 -> 33 |
  
  Programmatic `row.focus()` already repainted nothing before this change (about 20-40 ms of frame time either way). The "before" runs were taken on a more heavily loaded machine than the "after" runs, so only the order of magnitude is meaningful.

## 0.5.0

### Minor Changes

- acaf680: Drag-move, drag-resize and drag-create-dependency now work in Canvas mode (>= 2,000 tasks). A drag is previewed with a ghost bar on a viewport-sized overlay canvas, so the main canvas is never repainted mid-gesture; hover cursors and link handles (hovered and selected bars) are drawn on the same overlay. Touch pan no longer steals a bar drag in Canvas under `withResponsive`, and a long-press under `withEditHooks` keeps the drag's 4 px slop on a Canvas bar. `InteractiveRendererHandle` gains the optional `hitTestBar` (returning the new `BarHit` / `BarZone` types, exported from `@fluxgantt/core/render`), and `hitTestRow` results gain an optional `onBar`.
- 128700d: `withResponsive()` now supports two-finger pinch to zoom on the chart (SVG and Canvas): each pinch past 1.4x / 0.7x steps one view mode, anchored at the fingers' midpoint, and cancels any pan, drag or long-press in progress. Opt out with `withResponsive(g, { pinchZoom: false })`. A pinch with both fingers on the sticky header band stays a browser gesture.
- 630bc02: Right-to-left charts. New subpath `@fluxgantt/core/rtl` exports `withRtl()` (no new methods) and `GanttConfig` gains `rtl?: boolean` (default `false`, read only by `withRtl`, inert without it, construction-time only). With `rtl: true` the whole chart is mirrored in both renderers: the earliest date and the label column sit at the right, text stays upright and gets an RTL base direction, the container gets `dir="rtl"` (restored on unmount), and `exportSvg()` / `exportPng()` (SVG and Canvas mode) export the mirrored chart. Zoom anchoring, `scrollToTask()` and `scrollToDate()` use the logical scroll offset of a RTL scroll container (`scrollLeft` runs from 0 down to negative). Dragging a bar visually left moves it later; resize grabs the visually-left (end) edge; the link rubber band starts at the mirrored handle; Canvas hit-testing, the drag overlay and edit-hook label classification follow the mirror. Not included: translated built-in strings (use `messages`), a runtime toggle, left-edge resize. See the new "Right-to-left charts" docs page.
  
  Additions to published types (all optional, marked for `withRtl`; do not rely on them): `SvgRendererOptions.onPaint`, `CanvasRendererOptions.rtl` and `InteractiveRendererHandle.mirrorX` (the single "is mirrored" predicate); `hitTestRow` results gain an optional `onLabel`. The new `with-rtl` size fixture is `withRender + withRtl`; every existing fixture grew by at most 61 B (hello world, `+ withIo` and `+ withConflicts` by 0 B) and no existing limit moved.
  
  `@fluxgantt/react` and `@fluxgantt/vue`: new `rtl` prop (construction-time; change `key` to switch). Both compose `withRtl` unconditionally, which is a no-op unless `rtl` is true; the cost is about 400 B gzip in every wrapper bundle, including left-to-right ones (a deliberate choice: one composition, no dynamic import).
- 9702f98: The SVG chart now pins its label column to the inline-start edge on horizontal scroll (Canvas still scrolls it), together with the date axis and a top-left corner, all inside one new wrapper `div.fg-timeline__layer` between the container and the chart `<svg>`. Visible and structural changes:
  
  - Hosts that select `container > svg` break (the wrapper is in between); `container.querySelector('svg')` is still the chart. `SvgRendererHandle.pointerEventTarget` is now that wrapper (`HTMLElement`), and `InteractiveRendererHandle` gains `container`. New classes: `fg-timeline__layer`, `fg-timeline__sticky-column`, `fg-timeline__sticky-corner`.
  - Any container `display` now works (flex and grid hosts, auto height); the old float and negative margin are gone. Container `padding` still shifts the pinned layers and `scrollToTask`/`scrollToDate` by its size.
  - The pinned column is drawn by `aria-hidden` clones of each label and toggle; the real labels stay in the chart for assistive tech and export and are hidden on screen. A name wider than `labelColumnWidth` is cut at the column edge on screen (exports keep the full name). The column ground is `var(--fg-bg, #fff)`: set `--fg-bg` on a non-white page.
  - Clicking a pinned label or toggle behaves like clicking the real one; clicking the blank column or the date band now clears the selection (the band used to swallow clicks). Tests that count `[data-task-id]`/`.fg-timeline__row-label` over the whole container also see the clones: scope to `svg.fg-timeline`.
  - Dividers are pixel-snapped (header line at y 31.5, label line at x offset - 0.5): one crisp line instead of two half-covered rows, which also fixes the darker line at scrollTop 0. Exported SVG reflects the new coordinates.
  - Horizontal `scrollToTask`/`scrollToDate` numerics for SVG shift by the label width: the bar now parks right of the column, not under it.
  - `withResponsive()` also sets `touch-action: none` on the wrapper so a finger on the pinned layers pans.

### Patch Changes

- 1669969: Recover bundle headroom: the internal `GanttInternal` / `MountState` / pointer-drag member names are shorter (property names survive minification and repeat across every mixin), undo and redo share one `applyOp`, the CPM and cascade passes share one `indexGraph`, the pointer-drag coordinator owns the drag chrome (class + cursor) the three recognizers each used to repeat, CSV and JSON import share their optional-field and array-limit helpers, and four explanatory diagnostic tails nothing asserts on are shorter (duplicate task id in `createGantt`/imports, the `computeGridColumns` guard, the working-calendar iteration guard, a CPM internal error). The retained phrases are `duplicate task id`, `exceeded max column guard`, `exceeded max iteration guard`. No public API or behavior change; exported SVG output is byte-identical.
- 92f5958: Arrow-key navigation now scrolls the SVG chart so the focused row stays visible below the pinned header (also in Firefox, without relying on `scroll-padding`). ArrowUp/ArrowDown and Shift+Arrow move `scrollTop` by the minimum needed and never touch `scrollLeft`; pointer focus still does not scroll.
- d7d27db: SVG charts at 2000 tasks repaint 2-5x faster, and mount 4x faster. A zoom, collapse, selection change or `updateTask` used to recompute the critical path and paint the whole chart **twice**; a cold `mount()` painted three times. Now:
  
  - the critical path and rollup are memoized per mount by the task + dependency store revisions (a zoom, collapse or selection change reuses them; `refresh()` still recomputes);
  - each reactive run paints once: `SvgRendererHandle.update()` and `CanvasRendererHandle.update()` take an optional second argument `options` (additive, merged exactly like `setOptions()` before the single repaint; Canvas rolls both back if the render throws);
  - the constructor paint is the complete one (critical path and rollup included), and the effect's first run no longer repeats it unless an initially selected row owns the focus; `critical-path:computed` still fires once on mount, before `renderer:selected` (also when a Canvas construction failure falls back to SVG, which now reuses the already-derived critical path instead of recomputing it);
  - `computeGridColumns` parses the holiday list once instead of once per column;
  - `aria-label` date formatting is memoized (bounded: cleared at 512 entries), removing one `Intl.DateTimeFormat` construction per date per task per repaint, the largest remaining per-render cost;
  - two diagnostic warnings lost their second sentence, and the focus restore scans for the row by attribute instead of building a `CSS.escape`d selector (bytes).
  
  Exported SVG is byte-identical. A cyclic dependency graph now warns once per data revision instead of once per repaint.
  
  Measured on a quiet Mac, Chromium, 2000 SVG tasks, median ms to two animation frames (before -> after, full renders per operation): mount 3500 -> 830 (3 -> 1), zoom 2350 -> 500 (2 -> 1), setDensity 940 -> 450 (1 -> 1), collapse 2100 -> 850 (2 -> 1), select 2100 -> 550 (2 -> 1), select all 2100 -> 600 (2 -> 1), `updateTask` 2100 -> 860 (2 -> 1). Raw after-samples (20 fresh pages, ms): zoom 506,578,555,491,495,496,565,561,494,518,503,500,492,470,530,500,486,485,479,459; select 2403,2027,2005,1753,860,666,627,684,620,596,590,570,575,621,574,560,542,546,532,556 (the first five ran under heavy machine load); density 547,499,601,549,536,514,501,499,500,501,510,507; collapse 1187,1149,1245,1385,790,806,648,727,663,653,663,699 and selectAll 677,719,666,1353,1376,1400,1427,1587,1295,793,759,835 (both with a loaded stretch at the start or middle); updateTask 989,967,963,948,935,873,1053,878,896,855,842,863,946,871,909,854,865,824,860,839; mount 836,809,826,904,898,846,797,814,806,800,825,810,810,822,825,838,885,873,866,863. Bundle (measured on master as of #113): `+ withRender` 14755 B, kitchen sink 24069 B (507 B headroom left), hello world 7584 B.
  
  Also: the parsed holiday set is cached per `holidays` array (revalidated by timezone and length), worth ~10% on long-range mounts and ~8% on `updateTask` (long range, 20 holidays: mount ~7.0 s, updateTask ~7.2 s versus 7.6-8.1 s without), +60 B.
  
  Not done, deliberately: row-level patching for selection/focus (selection is still ~550 ms against the 50 ms target).

## 0.4.0

### Minor Changes

- 7d4664d: Exports now carry the chart's ground. `exportSvg()` adds a full-size background `<rect>` (first rendered element, after `<title>`) to the exported copy, and `exportPng()` fills with the same color. The default is the chart's resolved `--fg-bg` custom property (`#0a0a0a` under `withTheme` dark), falling back to `#ffffff`, so a dark chart no longer exports as pale text on white or on a transparent page. `ExportSvgOptions` gains `background` (a hex/`rgb()`/`hsl()` color, a plain keyword, or `'transparent'`); an invalid value throws. Behavior change: `exportSvg()` was previously transparent, so hosts compositing the SVG over their own background should pass `background: 'transparent'`. Light charts with no `--fg-bg` export `#ffffff` PNGs exactly as before. Also trims a few diagnostic message tails (CSV unknown column, date length, JSON `schemaVersion`, PNG size/scale errors) to keep the bundle budget.
- 3480f95: The SVG renderer now pins the date axis to the top of the scroll container (Canvas already did). The header is replicated in a `position: sticky`, `aria-hidden` `<svg class="fg-timeline__sticky-header">` placed after the chart `<svg>`, so `container.querySelector('svg')`, the ARIA grid, the exported SVG/PNG and drag/hit-testing are unchanged.
  
  Observable changes:
  
  - The container gains one sibling `<svg>` (`.fg-timeline__sticky-header`), and the chart `<svg>` gets `style="display:block"` (no inline descender gap under the chart; the exported SVG root carries it too).
  - The label-column corner of the header is now painted with the header colour (`--fg-bg-subtle`) in SVG mode, so scrolled row labels do not show through the date axis.
  - `scrollToTask` and `setDensity` use the same coordinates for SVG and Canvas: `align: 'start'` now puts the row directly under the 32px header (`scrollTop = row.y`), and the usable row band is `clientHeight - 32`. SVG `scrollTop` values shift by 32px compared with 0.3.x.
  - Pointer events over the pinned header no longer reach the chart `<svg>`: clicking the header no longer clears the selection, and a dependency drag released over it links nothing.
  - Ctrl+wheel zoom is now bound to the chart container, so it also works over the pinned header (and over blank container area).
  - While mounted, the container's inline `scroll-padding-top` is `32px` so natively focus-scrolled rows stop below the header. A host-set inline value is overwritten while mounted and restored on unmount.
  - The container must be laid out as a block or grid, not a flex container: a float is ignored on a flex item, so a flex row places the pinned header beside the chart and a flex column with an auto height collapses to about 32px (a flex column with a fixed height is fine). Give the scroll container no `padding-top` (a sticky box pins at the padding edge, so rows would show through the strip above it). The label column still scrolls away horizontally.
  - Hosts where the page scrolls instead of the container (no `overflow`) now get the header pinned to the browser viewport top while the page scrolls through the chart; a fixed host navbar will cover it. Layout is unchanged.
  - Right-to-left hosts: the header follows the chart's inline-start edge (`float: inline-start`), so the date labels stay aligned with the day columns.
  - Firefox ignores `scroll-padding-top` when focusing an SVG row (it scrolls the container to the top); this predates the change.

### Patch Changes

- 370c132: Fix overlapping timeline header labels: the header is now two tiers (month or year spans above, left-aligned at the span start; days or months below) with width-aware label selection in both the SVG and Canvas renderers and their exports. No label leaves the chart area or is clipped by the right edge, and the dense tiers use one uniform stride. The header font is pinned (inline `12px system-ui, sans-serif`, so a host `text { font-size }` rule cannot break the fit and exports match the live view; row labels still inherit the host font). `GridColumn.label` in week view is now the day number only (the weekday was dropped to fit 24px columns). The default `--fg-fg-muted` fallback (`#71717a` to `#6b6b73`) is darker so the header text meets WCAG AA contrast (4.8:1, was 4.39:1) on the light header background; hosts that set `--fg-fg-muted` themselves are unaffected.
  
  Also fix a pre-existing Canvas paint-order bug: when the chart was scrolled vertically, task bars and label-column row text painted into the pinned header band and covered its labels. Row, dependency and focus-ring paints are now clipped to the row band below the header.
- 0c280ad: `withTheme` now restores the mount container's prior inline `--fg-*` values on `unmount()` (and stops following `prefers-color-scheme` while unmounted), so a host-owned container is no longer left dark after the chart is unmounted.

## 0.3.1

### Patch Changes

- a733406: `withTheme()` no longer wipes host-set inline `--fg-*` custom properties on the mount container.
  Switching to light (or `destroy()`) used to remove all 13 dark tokens unconditionally, deleting any
  inline override the host had put on the same element, even when the chart had never been dark. It now
  records each property's prior inline value before writing the dark tokens and restores exactly that
  on light / `destroy()`; applying light to a container it never darkened is a no-op. An unknown
  `config.theme` now throws at construction (as `setTheme` already did) instead of being accepted silently.
- 75db6a1: Trim shipped bytes: the injected `<style>` text is minified (same rules, no comments), PNG option validation is a single internal helper, and five diagnostic messages have shorter wording (the working-calendar iteration guard, the `with*` mixin "no internal state" error, the missing-Temporal error, and the hierarchy-depth / grid-column guards). The retained phrases are `exceeded max iteration guard`, `has no internal state`, `Temporal API is not available`, `exceeds max depth` and `exceeded max column guard`; only the explanatory second sentences were dropped. No API or behavior change; exported SVG output is byte-identical.

## 0.3.0

### Minor Changes

- bbfeebf: `exportSvg()` and `exportPng()` now work when the chart is mounted in Canvas mode (above the
  2000-task auto-switch threshold) instead of throwing "not available while mounted in
  Canvas-rendering mode". Both export the whole chart, not just the visible window. `exportSvg()`
  stays synchronous: it rebuilds an off-screen SVG from what the canvas last painted and runs it
  through the same sanitizing pipeline as SVG mode (it throws above 5,000 tasks). `exportPng()` paints
  the full chart straight into an offscreen canvas in a lazily loaded chunk, so SVG-only consumers pay
  nothing; it rejects with an actionable error past the browser's canvas size limits, so prefer
  `exportSvg()` for very large charts.
- bbfeebf: Add schedule conflict detection. The pure `detectConflicts(tasks, dependencies, calendar, options?)`
  function is exported from the main entry, and the opt-in `withConflicts()` mixin on the new
  `@fluxgantt/core/conflicts` subpath adds `detectConflicts()` and the `conflict:detected` event to an
  instance. Three conflict kinds are reported: `dependency-violation` (per violated dependency, same
  rule as the auto-scheduling cascade), `outside-parent` and `invalid-span`. `conflict:detected` runs a
  watcher only while a listener is subscribed, is microtask-coalesced, fires only when the set changes
  (`[]` when it clears) and does not fire on subscribe. New `Conflict` and `ConflictKind` types.
  Purely additive: existing bundle sizes are unchanged.
- bbfeebf: Add host edit hooks. The opt-in `withEditHooks({ longPressMs? })` mixin on the new
  `@fluxgantt/core/edit-hooks` subpath emits `task:activated` (double-click, Enter on a leaf row, F2)
  and `task:context-requested` (right-click, ContextMenu key, Shift+F10, touch long-press), so the host
  builds its own editor and menu. Payloads are `{ taskId, part, source, clientX, clientY }`; the
  context event also carries `preventDefault()`, which suppresses the native menu only when called.
  Both fire in `readOnly` charts, Enter on a summary row still collapses, and Canvas never reports
  `part: 'bar'`. Also adds `GanttConfig.enableDependencyDrag` (default `true`): `false` renders no
  link handles and wires no drag-create-dependency. New `TaskActivatedPayload`,
  `TaskContextRequestedPayload` and `TaskHitPart` types. Purely additive: existing bundle sizes grow
  by under 60 B (the flag) and the mixin is not part of any existing fixture.
- bbfeebf: Add `scrollToTask()`, `scrollToDate()` and runtime `setDensity()` as an opt-in `withViewport()`
  mixin on the new `@fluxgantt/core/viewport` subpath. `scrollToTask` scrolls a task's row and bar
  into view (expanding collapsed ancestors by default, never moving focus or selection),
  `scrollToDate` scrolls horizontally to a date, and `setDensity` changes row density on a live chart
  while keeping the top visible row in place. `viewport:changed` gains an optional `density` field
  (present only when emitted by `setDensity`). After `setDensity()` is called, `withResponsive` stops
  switching density. `@fluxgantt/react` and `@fluxgantt/vue` compose `withViewport`, so the methods
  are available on `FluxGanttRef` and the `useFluxGantt` instance.

### Patch Changes

- bbfeebf: Canvas renderer: keep the roving-tabindex (focused) row in the hidden ARIA layer even when a far scroll moves it outside the virtualized row window. Previously it was dropped, which lost DOM focus, left zero `tabindex="0"` rows (no Tab stop) and tripped axe `scrollable-region-focusable`.
- bbfeebf: A drag-move shorter than half a day (it snaps to a zero-day delta) no longer rewrites the task. Before, it re-stored the start as a `ZonedDateTime` of the same instant without emitting `task:moved`; now it commits nothing (no store write, no history entry).
- bbfeebf: Fix keyboard navigation desyncing from pointer selection. Clicking (or Ctrl+clicking) a bar now moves the roving-tabindex row to that task, so ArrowUp/ArrowDown/Enter/Space continue from the row you clicked instead of from wherever the last key press left off. Before, after a click the next arrow key could appear to do nothing (the internal focus moved but the selection, and so the repaint, did not change).
  
  The roving row now also follows DOM focus itself: a programmatic `row.focus()` (for example a host returning focus to a row after closing its context menu) and a right-click on a row both update it, so Enter on that row no longer acts on a stale row (a summary collapsing instead of the focused leaf activating).

## 0.2.1

### Patch Changes

- 020c4fc: Document the whole published API in `README.md`: undo/redo, zoom, hierarchical selection and
  `duplicateTask()` shipped in 0.2.0 with no mention on the npm page. No code change — but the
  README is part of the tarball, so it needs a release to reach npmjs.com.

## 0.2.0

### Minor Changes

- cb53a4e: feat(core): announce hierarchy depth with `aria-level` on treegrid rows
  
  Rows in a hierarchical chart now carry `aria-level`, the 1-based nesting depth, in both the SVG
  renderer and the Canvas renderer's hidden accessibility layer. A screen reader can therefore
  announce how deeply a task sits in the hierarchy — previously the only structural cue in the
  accessibility tree was `aria-expanded`, which says whether a row can be expanded but nothing
  about where it sits.
  
  Two details are worth knowing if you assert on the rendered ARIA:
  
  - Unlike `aria-expanded`, which is omitted on a leaf, `aria-level` appears on **every** row of a
    tree, leaves included — a leaf still has a real depth.
  - It is emitted only when the chart is a tree (`role="treegrid"`). A flat project stays
    `role="grid"` and no row carries `aria-level`, because WAI-ARIA permits the attribute on a row
    only under a `treegrid` owner; emitting it under a plain `grid` would be a real violation
    rather than harmless extra metadata. With no hierarchy every row is trivially level 1 anyway.
  
  Canvas derives the level from the full-tree layout rather than the virtualized window, so a row's
  announced level does not change as it scrolls into view.
  
  No API change — this is purely additional markup on rendered rows.
- 58284cf: Scaffold i18n: `GanttConfig.messages` and `GanttConfig.ariaLabel`
  
  English stays the only language core ships. What is new is the structure by which a host supplies
  another one — and a fix to the shape that made the old string untranslatable in principle.
  
  - **`messages.taskLabel`** replaces the per-task `aria-label` sentence wholesale. It receives all
    of the state (`name`, Intl-formatted `startLabel`/`endLabel`, localized `progressPct`,
    `isCritical`, `isSelected`, `locale`) and returns a finished string. A fragment table was
    deliberately rejected: the built-in label used to compose by appending (`base` + `', critical
    path'` + `', selected'`), which no verb-final or inflecting language can accept no matter which
    fragments are swapped in. Whole sentences also mean zero message-format parser bytes.
  - **`ariaLabel`** names the chart as a whole. It existed on both renderer option types but was
    unreachable through the facade, so `'Gantt chart'` was un-overridable — including in the
    `<title>` of every exported SVG/PNG, which now follows the host's value.
  - **`progressPct` is now localized.** The dates went through `Intl` but `Math.round()` did not, so
    an `ar-EG` or `hi-IN` host got Western Arabic digits beside Arabic-Indic ones in one sentence.
  - A host formatter that throws or returns a non-string falls back to the English sentence, and its
    return value is coerced and capped at 400 characters. The fallback is deliberately **silent**:
    this runs once per task per repaint, so a `console.warn` would emit thousands of identical lines
    in a single paint of a large chart.
  
  Additive and non-breaking — with no `messages`, the output is byte-identical to before (no visual
  baseline moved). Both fields are read once at `mount()`, like `locale`; there is no `setMessages()`.
  React and Vue inherit them structurally, with no wrapper changes.
  
  Also: the two renderer-option builders in `render/mixin.ts` were merged into one. The
  `withRender + withInteraction` budget moved 19 → 19.5 KiB — see CLAUDE.md golden rule 5 for the
  measurements behind that exception.
- c103cfd: Draw summary bars at their rolled-up span via the new `GanttConfig.rollup` provider.
  
  Pass an aggregation to `createGantt` and every task that has children is painted from its
  earliest descendant start to its latest descendant end, with duration-weighted aggregate
  progress announced in its `aria-label`. The core implementation satisfies the contract as
  written:
  
  ```ts
  import { createGantt, computeRollup } from '@fluxgantt/core';
  import { withRender } from '@fluxgantt/core/render';
  
  const gantt = withRender(createGantt({ tasks, rollup: computeRollup }));
  ```
  
  It is a function rather than a boolean flag on purpose: importing `computeRollup` into the
  render layer would cost ~400 B gzip in every `@fluxgantt/core/render` bundle, including those
  that never enable rollup. Injecting keeps those bytes in the graph of the host that asked for
  them, and makes a custom aggregation (different weighting, a baseline span) a supported case.
  
  Rollup is derived on read and never written back: `getTasks()`, `exportJson()`, undo/redo and
  `computeCriticalPath()` all keep reporting the authored dates. The one behavioral consequence
  beyond pixels is that a bar drawn at a rolled-up span is not drag-movable or drag-resizable —
  the geometry under the cursor is not an authored value there is any well-defined way to
  commit. Omitting `rollup` (the default) leaves rendering byte-identical to before.
  
  Also exported: `RollupProvider`, `RolledUpRow` and `RolledUpSpan` types.
- 5e4c470: Add light/dark theme switching via a new opt-in `withTheme()` mixin on `@fluxgantt/core/theme`.
  
  ```ts
  import { withTheme } from '@fluxgantt/core/theme';
  
  const gantt = withTheme(withRender(createGantt({ tasks, dependencies })));
  gantt.mount(el);
  gantt.setTheme('dark'); // 'light' | 'dark' | 'auto' (default, follows prefers-color-scheme live)
  ```
  
  `withTheme` sets the dark palette as inline `--fg-*` custom properties on the mount container and
  removes them again for light, so both renderers and `exportSvg()` follow with no renderer change.
  Also adds `getTheme()` / `getResolvedTheme()`, and `GanttConfig.theme` to seed the initial value.
  
  Theming ships as a mixin rather than `gantt.setTheme()` on the facade so that consumers who never
  switch themes pay nothing for it: every existing bundle fixture is unchanged.
- 31c1296: Paint task progress: every non-milestone bar now carries a `.fg-task__progress` overlay.
  
  `Task.progress` has always been required, aggregated by `computeRollup()`, and announced by
  screen readers — a bar's `aria-label` has read `"(N% complete)"` since the first renderer.
  Nothing ever painted it, so sighted users saw a plain bar while assistive technology reported
  a percentage. This closes that name/role/value gap in both the SVG and Canvas renderers.
  
  The overlay is drawn over the bar and under the focus ring, at a width of `progress` times
  the bar width, in `--fg-task-completed` (default `#10b981`, previously declared but unused).
  Its fraction resolves exactly as the `aria-label` does — the rolled-up aggregate when a
  `rollup` provider supplies one, the authored `task.progress` otherwise — so the painted and
  the spoken value cannot drift apart.
  
  No new API: there is no flag to turn it on. A progress bar is what a Gantt chart is for, and
  plumbing an option through `GanttConfig` and both renderers would have cost bytes in the
  budget fixture with the least headroom.
  
  Details worth knowing:
  
  - Milestones never get a fill. They render as a rotated square, where a partial fill reads as
    a different shape rather than a different value — the same exemption `layoutTaskBar` and
    `buildTaskAriaLabel` already apply to rollup.
  - A task at `progress: 0`, or with a zero-width bar, emits no element at all.
  - `progress` is clamped to 0..1 at paint time. It is validated by `setProgress` and on import,
    but not by `addTask`, so an out-of-range or `NaN` value can reach the renderer; unclamped it
    would paint past the bar's own edge.
  - The fill is set inline rather than by a CSS rule, so `exportSvg()` bakes it like every other
    painted value instead of exporting an unstyled (black) rect.
  - Resizing a bar scales its fill live, keeping the fraction proportional for the whole gesture.
  
  This changes the appearance of every existing chart — an intended visual change, not a
  breaking API change. Hosts that want the old look can set `--fg-task-completed` to match
  `--fg-task-default`.
- 334debe: Add responsive/touch adaptation via a `withResponsive()` mixin on the new
  `@fluxgantt/core/responsive` subpath.
  
  A chart already worked with a finger — every gesture is built on Pointer Events — but it did not
  *adapt*: the label column stayed 160px on a 393px phone, rows stayed 32px, resize edges stayed 8px,
  and the browser's own scroll gesture killed any drag that started on a task bar.
  
  ```ts
  import { withResponsive } from '@fluxgantt/core/responsive';
  
  const gantt = withResponsive(withInteraction(withRender(createGantt({ tasks }))));
  gantt.mount(el); // adapts itself
  ```
  
  Under `matchMedia('(pointer: coarse)')` — a real touchscreen, not a narrow window — it switches to
  the new `'touch'` density (48px rows), clamps the label column to
  `min(160, max(96, containerWidth * 0.4))` and re-clamps it on every container resize, widens the
  resize edge zone to 24px and the link-handle radius to 12px (⌀24, meeting WCAG 2.2 SC 2.5.8's
  24x24 minimum at Level AA), and takes over panning so a `pointerdown` on a task bar reaches the
  drag recognizers untouched while one anywhere else scrolls the container. Native pinch-zoom is
  suppressed while a finger is on the chart; chart-level pinch-to-zoom is a separate change.
  
  Also public, usable without the mixin:
  
  - `Density` gains `'touch'` (48px rows, `--fg-row-height-touch`).
  - Both renderers accept a `labelColumnWidth` option and expose `getLabelColumnWidth()`.
  
  Composing nothing new costs nothing: all six pre-existing bundle fixtures are byte-identical.
- 4ad3ec0: Add the today marker: a vertical rule at the current instant, drawn across the full chart
  height (header band included) in both the SVG and Canvas renderers.
  
  Complements the existing `--fg-grid-today` column shading rather than replacing it — the wash
  says "this day is today", the line says "we are here within it". At `viewMode: 'year'`
  (1 px/day) the shaded column is a hairline and the marker is the only legible signal.
  
  Always on, no configuration and no timer: the position is recomputed from the clock on each
  render. When "now" falls outside the chart's time range the marker is omitted entirely rather
  than clamped onto an edge, where it would read as "today is the first day of this project".
  The rule is painted with `--fg-task-critical`, written inline so it survives `exportSvg()`,
  and is `aria-hidden` (decoration under a `role="grid"`/`"treegrid"` root).
  
  It ships without the "Today" text label the design originally called for: the label did not
  fit the `withRender + withInteraction` gzip budget, and golden rule 5 says shrink the feature
  rather than the budget.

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

## 0.1.0

### Minor Changes

- f040cf9: feat(core): Canvas paint layer (internal, unwired)

  Add `createCanvasRenderer(container, input, options?)` in `render/canvas-renderer.ts` — a
  Canvas 2D counterpart to `createSvgRenderer`, built on the same headless `renderer-base.ts`
  layout math (time-scale, row/bar/dependency geometry, grid columns). Paints the day grid and
  header, hierarchy-indented task bars (including rotated-diamond milestones), FS/SS/FF/SF
  dependency arrows (hand-drawn arrowheads — Canvas has no `<marker>`), critical-path dashed
  outlines, and selection outlines, with `update()`/`setOptions()`/`destroy()`/`getTimeScale()`
  on the returned handle.

  This is **Ticket 1 of 3** of the Canvas renderer effort (`.claude/work/plan-canvas-renderer.md`):
  a standalone, inert module with **no public API surface change**. It is intentionally not
  re-exported from the package barrel, not wired into `mount()`'s renderer-selection logic, and
  not reachable by any published entry point — verified to add zero bytes to the built
  `dist/index.js`/`dist/index.cjs` (gzip size unchanged). It duplicates a handful of layout
  constants locally rather than importing from `svg-renderer.ts`, by design, to keep the two
  renderers independently tree-shakable ahead of Ticket 3's dynamic-`import()` wiring and
  automatic SVG↔Canvas switching (at the 2000-task threshold per `architecture.md`).

  Security-hardened the same way as the SVG renderer: `task.name` only ever reaches the canvas
  through `ctx.fillText()`'s literal argument (never interpolated into `ctx.font` or any other
  property), `task.color` is only used after passing the shared `validateTaskColor()` whitelist,
  and the renderer never calls `createPattern`/`createLinearGradient`/`createRadialGradient`.
  Sets `role="img"` and a capped `aria-label` as a stopgap — explicitly documented as not
  WCAG 2.1 AA-sufficient on its own; full keyboard/SR parity with the SVG renderer is out of
  scope for this ticket.

- 02a9e59: feat(core): Canvas a11y hidden layer + click-select/keyboard-nav parity (internal, unwired)

  Ticket 2 of 3 of the Canvas renderer effort (`.claude/work/plan-canvas-renderer.md`), building on
  Ticket 1's `createCanvasRenderer()`. Adds the offscreen ARIA grid layer mandated by spec §8.5 (real,
  focusable per-row DOM elements — `role="row"`/`role="gridcell"`, roving `tabindex`, `aria-selected`,
  `aria-rowindex`/`aria-rowcount`) mirroring the accessible-name contract `svg-renderer.ts` already
  establishes, so a Canvas-mode chart is not an a11y regression versus SVG.

  Introduces a shared `InteractiveRendererHandle` type (`{ interactionRoot, pointerEventTarget }`) that
  both `SvgRendererHandle` and `CanvasRendererHandle` extend, letting `enableClickSelect`/
  `enableKeyboardNav` retype to this narrower interface with no change to `gantt.ts`. Adds
  `CanvasRendererHandle.hitTestRow(clientX, clientY)` for O(1) pixel-space row hit-testing (no
  `viewBox`/DOM-hit-test equivalent exists for Canvas), so real mouse clicks on the visible `<canvas>`
  resolve to a task row exactly like SVG's DOM-based click-select. Adds a self-contained
  `focusin`/`focusout`-driven repaint that paints a focus ring (new `--fg-task-focus`/
  `--fg-task-focus-width` tokens) with a reentrancy guard against the render's own focus-restoration
  step. Relocates `buildTaskAriaLabel()` into the shared, still-DOM-free `renderer-base.ts` so both
  renderers produce identical accessible names. The hidden layer's DOM uses distinct
  `fg-timeline-canvas__*` classes (not SVG's `.fg-timeline__row`/`.fg-task`) so host/theme CSS can't
  accidentally target the offscreen layer; row/task lookups elsewhere use the renderer-agnostic
  `data-row-index`/`data-task-id` attribute contract instead of class selectors.

  Explicitly excludes drag-move/drag-resize/drag-create-dep — those stay SVG-only in v1 (Canvas has no
  cheap pixel-space-hit-test equivalent for drag gestures; a materially larger, separate problem, see
  the plan doc). Still not re-exported from the package barrel and not wired into `mount()`'s
  renderer-selection logic — that's Ticket 3.

  Note: this ticket was rebased onto the separately-shipped canvas-dimension-guard fix (patch release,
  `createCanvasRenderer()` no longer silently blanks past the ~65,535px browser backing-store limit —
  it now throws a structured `CanvasDimensionExceededError` instead). `createCanvasRenderer()` still
  has no virtual scrolling and sizes its canvas bitmap to the full row count, so the guard can still
  trip on very large projects; Ticket 3 (the `>2000`-task auto-switch) must catch that error and fall
  back to `createSvgRenderer()` rather than letting it propagate out of `mount()`.

- 59df15a: feat(core): wire Canvas renderer into `mount()`'s automatic SVG↔Canvas switch

  This is **Ticket 3 of 3** of the Canvas renderer effort (`.claude/work/plan-canvas-renderer.md`).
  `mount()` now decides once, at mount time, between the SVG renderer (task count `<=
CANVAS_AUTO_SWITCH_THRESHOLD`, 2000) and the Canvas renderer (task count above it), reachable via
  `await import('./render/canvas-renderer.js')` so Canvas code only enters the bundle for consumers
  whose datasets actually need it. Any failure along that path (dynamic-import failure,
  `CanvasDimensionExceededError`, or any other construction error) falls back to SVG automatically,
  with one `console.warn` explaining why. A new `renderer:selected` event
  (`{ renderer: 'svg' | 'canvas', canvasFallbackReason?: 'dimension-exceeded' | 'load-failed' |
'construction-failed' }`) fires once per `mount()`/remount, letting a host app know which renderer
  actually ended up on screen. A monotonic mount-generation guard makes rapid `mount()` →
  `unmount()`/`destroy()` → `mount()` sequences race-safe against the async Canvas path resolving
  after it's been superseded.

  Bundle size verified unaffected for consumers who never exceed the threshold: hello-world and full
  core budgets both hold (see `pnpm size` output in the PR). Added `packages/core/tests/unit/gantt-
dom.test.ts` coverage for both renderer paths, the threshold boundary, all three fallback reasons,
  and the race-guard.

  ## Real-browser performance verification (spec-canvas-auto-switch.md §9.1/§9.3/§9.4)

  Added `tests/performance/canvas-mount.spec.ts` (new Playwright `performance` project,
  `devices['Desktop Chrome']`) and `examples/plain-html-demo/canvas-mount-perf-harness.html`. Budgets
  are real, empirically calibrated numbers (20 samples per case, 10 for the 10,000-task case — each a
  genuine cold `gantt.mount()` on a freshly-navigated page; committed budget = p75 × ~1.8-2x CI-safety
  margin, per spec §9.4's own calibration procedure), not placeholders:

  | Case                                                              | n   | median    | p75       | min       | max       | committed budget |
  | ----------------------------------------------------------------- | --- | --------- | --------- | --------- | --------- | ---------------- |
  | taskCount=2000, SVG (at threshold)                                | 20  | 2752.2ms  | 2777.2ms  | 2636.5ms  | 3436.8ms  | 5000ms           |
  | taskCount=2001, Canvas (just over threshold)                      | 20  | 2519.5ms  | 2538.8ms  | 2371.5ms  | 2578.3ms  | 4600ms           |
  | taskCount=2001, forced-SVG comparative path                       | 20  | 1897.4ms  | 1914.3ms  | 1862.5ms  | 1954.4ms  | 3500ms           |
  | taskCount=5000 (see finding 2 below — actually SVG-via-fallback)  | 20  | 6626.0ms  | 6646.4ms  | 6519.8ms  | 6761.4ms  | 12000ms          |
  | taskCount=10000 (see finding 2 below — actually SVG-via-fallback) | 10  | 13107.4ms | 13146.4ms | 12971.8ms | 13158.0ms | 26500ms          |

  Also added `tests/visual/canvas-auto-switch-boundary.spec.ts` (2000→SVG / 2001→Canvas boundary +
  a11y grid structure, through the real `mount()` path) and extended
  `tests/visual/canvas-renderer-webkit-dimension-guard.spec.ts` with a real-`mount()`-path case
  confirming the fallback (`console.warn` + `renderer:selected`) works under a second engine, not
  just through direct `createCanvasRenderer()` construction.

  ## Two empirically-confirmed findings that contradict the spec's stated assumptions

  Both are flagged here deliberately rather than papered over, per this project's own "call out
  spec conflicts, don't guess" principle. Neither is fixed in this ticket — both are architectural,
  out of this ticket's scope, and are recorded here as candidate follow-ups for maintainer review.

  **(1) Real Canvas `mount()` is currently SLOWER than a fair forced-SVG mount at the same task
  count**, not faster as spec-canvas-auto-switch.md §9.4c assumes. Measured fairly (both paths pay
  the same `computeCriticalPath()` + double-render cost `gantt.ts`'s `#mountSvg`/`#finishMount`/
  `#renderNow` actually perform) at taskCount=2001: Canvas median 2519.5ms vs forced-SVG median
  1897.4ms — Canvas is ~33% slower. Root cause: Canvas mode's hidden ARIA a11y grid layer (Ticket 2)
  unconditionally builds 4 DOM nodes per task row, an O(taskCount) DOM cost layered on top of the
  (cheap) canvas draw calls, which SVG's own DOM tree doesn't have to duplicate (SVG elements
  themselves ARE the accessible tree). `tests/performance/canvas-mount.spec.ts`'s comparative test
  asserts the true (inverted) relationship rather than a false claim in the spec's originally-
  intended direction, with a comment explaining how to flip it back once/if this is fixed. Likely
  follow-up: virtualize the a11y layer so it only builds DOM nodes for visible rows.

  **(2) Canvas is structurally unreachable for genuinely large flat/all-expanded projects — a more
  severe finding than (1).** `layoutRows()` (`renderer-base.ts`) has no collapse/virtualization
  concept: every task always produces exactly one row. Canvas's own (pre-existing, correct,
  unrelated-to-this-ticket) `MAX_CANVAS_DIMENSION_PX` guard (65,535px) is reached at just 2,047 rows
  at the default density (`ROW_HEIGHT.default = 32px`) — barely 47 rows above the 2,000-task
  auto-switch threshold itself. Confirmed empirically: flat 5,000- and 10,000-task datasets never
  actually render via Canvas; `mount()` picks Canvas (task count over threshold), the construction
  attempt throws `CanvasDimensionExceededError` internally, and it silently falls back to SVG
  (`canvasFallbackReason: 'dimension-exceeded'`, one `console.warn`) — a real, working-as-designed
  safety net from an earlier ticket, but it means the auto-switch cannot deliver Canvas rendering at
  all for the very "large project" sizes it exists to help. The two large-N performance test cases
  were relabeled to test this real reachable path (SVG-via-dimension-fallback) honestly rather than
  asserting a "successful Canvas mount" that cannot occur with this dataset shape today. Likely
  follow-up: collapse-aware or virtualized row layout, so a large task _store_ doesn't force a large
  row _count_ at mount time.

- 47c1a40: feat(core): cascade scheduling (opt-in `schedulingMode: 'auto'`)

  Add `computeCascade(tasks, dependencies, calendar, changedTaskIds)` — a headless, pure
  function that, when a task moves/resizes, computes which transitive successors must shift
  LATER to keep their FS/SS/FF/SF (+lag) relationship satisfied, respecting the working
  calendar. Push-only (never pulls a successor earlier), forward, downstream; the
  directly-changed task is authoritative and never re-derived.

  Wired into the facade opt-in via `GanttConfig.schedulingMode?: 'manual' | 'auto'`
  (**default `'manual'` — no behavior change**). When `'auto'`, `moveTask`/`resizeTask`/an
  `updateTask` that touches start/end/duration, and a drag commit, cascade their dependents,
  emitting `task:moved` for every shifted task. This closes the documented spec §7.2 gap as an
  opt-in (a later deliberate version bump can flip the default).

  `task.constraint` stays inert here (consistent with `computeCriticalPath`, a Pro seam).
  Internally, the shared FS/SS/FF/SF earliest-start math + topological sort were extracted to
  `compute/dependency-math.ts` and are now shared by critical-path and cascade (a
  behavior-preserving refactor — the CPM test suite is unchanged and green).

- 4f192b2: feat(core): collapse/expand hierarchy

  Add `toggleCollapse(id)`, `collapseAll()`, `expandAll()`, `isCollapsed(id)` on
  `GanttInstance`, a `GanttConfig.initialCollapsed?: TaskId[]` option, and a `collapse:changed`
  event carrying the full collapsed id set. Collapse state is a headless `CollapseStore`
  (`Set<TaskId>` + signal, mirrors `SelectionStore`) exported from the base barrel, so a
  `createGantt()` instance with no renderer attached can toggle state and emit events — the
  renderer is what reacts visually, not what owns the state.

  Only a task that currently HAS children can be collapsed; unknown or leaf ids are silently
  dropped rather than throwing, including in `initialCollapsed` at construction. Collapsing a
  row hides its entire subtree, not just its direct children. `removeTask()` prunes the
  collapsed set, matching the existing `SelectionStore` precedent.

  `layoutRows()` takes the collapsed set and emits only visible rows, so every consumer derived
  from it — painting, hit-testing, keyboard traversal, and the Canvas hidden ARIA layer — stays
  consistent by construction. Both renderers paint a chevron on rows with children; the SVG
  toggle is a real element (`.fg-timeline__row-toggle`), while Canvas hit-tests a glyph gutter
  band since it has no per-glyph DOM. `Enter` toggles the focused row and is inert on a leaf.

  Keyboard focus is corrected when a collapse hides the focused row: focus moves to the nearest
  VISIBLE ancestor rather than being lost or clamped to the last row. The mouse path batches
  the state change with that focus sync — effects run synchronously outside `batch()`, so an
  unbatched toggle would repaint while focus still pointed at a row about to be hidden, leaving
  the roving tabindex on a detached element with no further repaint to correct it.

  **a11y**: rows with children carry `aria-expanded`; leaves omit the attribute entirely rather
  than reporting `aria-expanded="false"`, which would announce them as collapsed containers.
  This forced a companion change: the root role is now derived per render — `treegrid` when the
  layout contains an expandable row, plain `grid` otherwise — because WAI-ARIA permits
  `aria-expanded` on a row only under `treegrid`. Emitting it under `role="grid"` is a
  serious-impact axe violation (`aria-conditional-attr`). Projects with no hierarchy emit no
  `aria-expanded` and keep `role="grid"`, so flat charts are unaffected. `aria-level` remains
  deferred.

  `exportSvg()` strips the toggle glyph alongside the existing link-handle strip — an exported
  static SVG has no click handler behind the chevron, so leaving it in would render a dead
  affordance.

- d3422c6: feat(core): critical path (CPM) compute layer

  Add `computeCriticalPath(tasks, dependencies, calendar, options?)` — a headless,
  pure-function forward/backward pass (ES/EF/LS/LF/slack) over FS/SS/FF/SF dependencies
  with lag/lead, honoring the working calendar. Detects cycles via Kahn's algorithm and
  throws `CyclicDependencyError` (`.taskIds`). Core schedules ASAP only; `task.constraint`
  is inert and never read — constraint resolution is exposed as a Pro-tier seam via
  `ComputeCriticalPathOptions.resolveConstraint`. Also exports `TaskSchedule` and
  `CriticalPathResult` types for the render layer.

- 5fc8746: feat(core): drag-create-dependency interaction

  Add `enableDragCreateDep(handle, getTasks, options)` — drag from a task bar's connector
  handle onto another task to create a dependency (default `FS`), committing once on drop via
  an `onDependencyCreated(fromId, toId)` callback. Registered as a third recognizer on the
  shared `pointer-drag.ts` coordinator with the highest priority, so a pointerdown on a handle
  wins over drag-move/drag-resize. Headless of any framework (raw Pointer Events); no
  `TaskStore`/`DependencyStore` coupling in the recognizer — the caller decides what to do.

  The SVG renderer draws two `.fg-task__link-handle` connector circles (start + end) per task,
  hidden by default and revealed on `.fg-task:hover` via a static inline `<style>` (pure CSS,
  zero required host CSS). A new `SvgRendererOptions.showLinkHandles` (default `true`) lets the
  facade omit them for a `readOnly` chart. A dashed rubber-band `<path>` previews the link
  during the drag (built with `createElementNS`, never interpolated markup).

  The facade wires it through a private `#commitCreateDep` that reuses the existing
  `linkTasks()` / `dependency:added` and silently reverts an invalid drop. Invalid links
  (self / duplicate pair / cycle) are now raised as a distinct `DependencyLinkError`
  (exported), so the silent-revert catch swallows only the expected validation rejections and
  lets real errors propagate.

  The shared coordinator's drag threshold is now radial (both axes) instead of horizontal-only,
  so a purely vertical link drag (to the task directly below) starts correctly — drag-move and
  drag-resize are unaffected.

- 7f4df10: feat(core): drag-move interaction

  Add `enableDragMove(handle, getTasks, options)` — pointer-drag a task bar horizontally to
  change its `start`/`end` (duration preserved), committing once on drop via an
  `onTaskMoved` callback. Headless of any framework (raw Pointer Events); no `TaskStore`
  coupling — the caller decides what to do in the callback. Day-snapped and DST-safe: the
  new dates are computed with calendar arithmetic (`.add({ days: N })`), never elapsed-time,
  so wall-clock time-of-day is preserved across DST boundaries.

  Also adds `SvgRendererHandle.getTimeScale()` so the interaction layer can convert pixels to
  dates through the renderer's single source of truth.

  Hardened per security review: `handle.destroy()` mid-drag now tears down the gesture (no
  leaked window listeners / detached DOM), the day-delta is clamped so a pathological pointer
  coordinate can't throw a Temporal `RangeError`, and a second concurrent pointerdown is
  ignored so a two-finger gesture can't orphan the first drag.

- 731902f: feat(core): drag-resize interaction

  Add `enableDragResize(handle, getTasks, options)` — pointer-drag a task bar's right edge to
  change its `end` (keeping `start`), committing once on drop via an `onTaskResized` callback.
  Right-edge only in v1; milestones are never resizable. Headless of any framework (raw
  Pointer Events); no `TaskStore` coupling — the caller decides what to do in the callback.
  Day-snapped and DST-safe (calendar arithmetic, wall-clock time-of-day preserved).

  Introduces an internal shared pointer-gesture coordinator (`pointer-drag.ts`): drag-move and
  drag-resize now register `PointerGestureRecognizer`s against ONE delegated `pointerdown`
  listener per renderer handle, with an explicit numeric priority so an edge-zone claim always
  wins over a whole-bar claim on the same pointerdown — deterministic regardless of
  registration order. `drag-move.ts` is refactored onto this coordinator behavior-preservingly
  (its existing tests pass unedited); the B1/B2/B3 hardening (destroy-wrap, day-delta clamp,
  second-pointerdown ignore) is preserved and now shared.

  The right-edge hit-zone reads the already-rendered `.fg-task__bar` `x`/`width` attributes
  plus one `svg.getBoundingClientRect().left`, so it needs no renderer change. Wired into the
  facade via a private `#commitResize` that reuses the existing `resizeTask()` pipeline
  (`differenceInWorkingHours` → validate → emit `task:resized` → cascade); no new public method.

- df70560: Wire `Ctrl/Cmd + D` (duplicate selected task(s)) into keyboard navigation. Matches
  `event.key === 'd' || event.key === 'D'` with `Shift` state irrelevant (no paired opposite action
  shares this key, unlike undo/redo's `z`/`Z`). Gated by `readOnly` (mirroring the existing
  `Delete`/`Backspace`/undo/redo gate) — `duplicateTask()` mutates the task store. Calls
  `preventDefault()` to suppress the browser's native "bookmark this page" shortcut; note some
  browsers (notably Firefox) do not honor `preventDefault()` for this specific reserved shortcut, a
  known cross-browser limitation. Unlike calling `gantt.duplicateTask()` directly (which leaves
  selection on the original task(s), unchanged), the keyboard gesture re-selects the newly created
  copies so they're immediately actionable (drag/reposition) without an extra click.
  `gantt.duplicateTask()` itself (shipped separately, PR #26) is unaffected — this only adds the
  keyboard trigger and, in the keyboard path specifically, the post-duplicate re-selection.
  `KeyboardNavOptions` gains one new required callback, `onDuplicateSelected`, for hosts constructing
  `enableKeyboardNav` directly.
- d4655c0: feat(core): duplicateTask()

  Add `duplicateTask(taskId?)` on `GanttInstance`. With an explicit `taskId`, duplicates exactly
  that task (throws via the existing `#requireTask` if it doesn't resolve). With no argument,
  duplicates the current selection in its insertion order; an empty selection is a safe no-op
  that returns `[]`.

  Built entirely on top of the existing `addTask()` — one call per copy, reusing its id
  generation, `createdAt`/`updatedAt` stamping, `task:added` emission, and undo-stack recording
  in full. A multi-select duplicate wraps its N `addTask()` calls in a single
  `#beginTransaction()`/`#endTransaction()` (mirroring `#commitDeleteSelected()`'s existing
  pattern), so the whole batch undoes/redoes as ONE history entry.

  Per-copy field handling: `id`/`createdAt`/`updatedAt` are always fresh (via `addTask`);
  `start`/`end` are offset to begin immediately after the source task ends, preserving the
  source's own working-hours span via the already-imported `addWorkingHours`/
  `differenceInWorkingHours`/`normalizeDate` helpers (each copy in a multi-select is offset from
  its OWN source, not a shared anchor); `progress` always resets to `0`; every other field
  (`name`, `priority`, `parent`, `type`, `constraint`, `resources`, `notes`, `color`, `meta`,
  `duration`) is copied verbatim via a shallow spread, matching `TaskStore.add()`'s own existing
  shallow-copy convention — no `"(copy)"` name suffix, no deep-clone. The copy starts with zero
  dependency edges; `duplicateTask` never touches `DependencyStore`.

  No new event — reuses `task:added`, fired once per copy. Not gated by `readOnly` (matches
  every other programmatic mutation method); throws after `destroy()`. Keyboard (Cmd/Ctrl+D)
  wiring is a separate follow-up ticket, not included here.

- ce92382: feat(core): PNG/SVG export

  Add `gantt.exportSvg(options?): string` and `gantt.exportPng(options?): Promise<Blob>` (and
  the underlying `exportSvg`/`exportPng` functions taking an `SVGSVGElement`). Both serialize the
  currently-mounted chart; they require a mounted renderer and throw (svg) / reject (png) with a
  clear "not mounted" message otherwise.

  `exportSvg` deep-clones the live SVG and, by default, bakes each element's `getComputedStyle`-
  resolved paint values inline so the output matches the host's actual theme (WYSIWYG, including
  any host override of `--fg-*` tokens) — accepting modern space-separated CSS Color 4
  serializations, reusing `Task.color`'s whitelist for the legacy forms. It strips the
  interaction-only link-handle circles and their hover `<style>`, promotes `aria-label` into a
  `<title>`, emits an XML declaration + `xmlns`. Security (security.md §1): user text stays inert
  (text nodes escaped by `XMLSerializer`), the `<title>` is set via `textContent`, and every
  baked value passes a safety gate that blocks `javascript:`/`expression(`/external `url()`.

  `exportPng` rasterizes the baked SVG onto a canvas (default solid-white background, overridable;
  `scale` for HiDPI) and resolves a `Blob`. It validates `scale`/`background`/dimensions up front
  (rejecting non-numeric SVG size, a degenerate sub-pixel scale, and outputs past the per-side or
  total-area canvas limit) so a bad request is a clear rejection rather than a silent blank raster.

  `exportPng` is a separate module importing `exportSvg` one-directionally, so importing only
  `exportSvg` never pulls the canvas path into a consumer's bundle. PDF/branding remains Pro
  (out of scope).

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

- 6096edb: feat(core): public facade `createGantt()` / `GanttInstance`

  Add the top-level API `createGantt(config)` — the single front door of `@fluxgantt/core`.
  It privately owns a `TaskStore` + `DependencyStore` (composed from the config data),
  exposes task ops (`addTask`/`updateTask`/`removeTask`/`moveTask`/`resizeTask`/`setProgress`/
  `getTask`/`getTasks`/`findTasks`), dependency ops (`linkTasks`/`unlinkTasks`/
  `getDependencies`/`getDependenciesOf`), `computeCriticalPath()`, a typed event bus
  `on(event, cb): UnsubscribeFn` (`task:added/moved/resized/progressed/removed`,
  `dependency:added/removed`, `critical-path:computed`), and lifecycle
  `mount`/`unmount`/`destroy`/`refresh`.

  The instance is fully headless until `.mount(container)` — mutations, compute, and the
  event bus all work with no DOM. `mount()` wires a reactive `effect()` (store revision →
  re-render + critical-path recompute) and drag-move (a drag commit flows through the same
  mutation pipeline as `moveTask`, so it emits the identical `task:moved` contract). `unmount()`
  detaches rendering but keeps state + subscriptions (remountable); `destroy()` tears
  everything down.

  Known gap (tracked, prerequisite before 1.0): no cascade — `moveTask`/`resizeTask` affect
  only the named task; dependents are not auto-shifted yet (spec §7.2 default). Not in v1:
  viewport/selection/IO/baselines/resources/AI methods, and the React/Vue wrappers.

- 26eb3d6: feat(core): wire `importJson`/`importCsv` into the `Gantt` facade

  Add `gantt.importJson(data, options?)` and `gantt.importCsv(csv, options?)` on
  `GanttInstance`, plus a `data:imported` event. Both wholesale-REPLACE the entire live
  task/dependency set — equivalent to what `createGantt({ tasks, dependencies })` would have
  produced from the same data, not a merge/append.

  The complete replacement dataset is validated and staged against throwaway store instances
  BEFORE any live store is touched, so a rejected import (invalid schema, or a cyclic
  dependency set — which the pure `importJson()` deliberately does not detect) leaves the live
  instance's tasks, dependencies, undo/redo history, and selection completely unchanged. On
  success, both undo/redo stacks are cleared (import is not itself undoable, same precedent as
  construction-time `config.tasks`/`config.dependencies` seeding), the selection is cleared,
  and exactly one `data:imported` event fires — never a `task:added`/`dependency:added` storm.
  Not gated by `readOnly` (matches every other programmatic mutation method). Both methods
  return an `ImportSummary` (`{ format, taskCount, dependencyCount }`), the same value emitted
  by `data:imported`; `importCsv`'s `dependencyCount` is always `0` (CSV has no dependency
  concept).

- 6e3bee5: feat(core): JSON + CSV import/export (IO layer)

  Add a headless, tree-shakable `io/` module for persisting/loading Gantt data:

  - `exportJson(tasks, dependencies, options?)` → a `{ fluxgantt: { schemaVersion, exported_at },
tasks, dependencies }` bundle (full JSON round-trip of logical fields); `importJson(input)`
    validates it against a hand-written schema and returns `{ tasks, dependencies }` to feed
    `createGantt(...)`.
  - `exportCsv(tasks, options?)` / `importCsv(csv)` — a flat, spreadsheet-friendly tasks CSV
    (RFC-4180). `gantt.exportJson()` / `gantt.exportCsv()` facade methods delegate over the live
    instance.

  Security-hardened per `.claude/rules/security.md` §2: always-on CSV formula-injection escaping
  on export (cells starting `= + - @` / tab / CR); CSV import takes values literally (never
  re-materializes a live formula, and never corrupts a third-party CSV); schema validation is
  reject-not-best-effort and atomic; import DoS limits (task/dependency count, string/date length,
  meta key-count + depth at every level, hierarchy depth, a pre-parse input-size gate); untrusted
  values are truncated in error messages. Dates serialize as ISO-8601 UTC instants via Temporal;
  duplicate-id and dependency-cycle detection are delegated to the store on `createGantt`.

  `importJson` validates but drops store-generated fields (`createdAt`/`updatedAt`, dependency
  `id`) — they're regenerated on re-import, so the round-trip guarantee is over logical fields.
  Not included (separate tickets/tiers): PNG/SVG/PDF export, MS Project XML I/O.

- fc07b88: feat(core): keyboard navigation (roving tabindex)

  Add roving-tabindex keyboard navigation over the timeline grid (`enableKeyboardNav`,
  `interaction/keyboard-nav.ts`), wired into `Gantt#mount()` alongside `enableClickSelect`.

  - **Arrow Up/Down** move focus one row at a time (select-follows-focus: the newly focused
    row replaces the current selection), with no wraparound at the first/last row.
  - **Shift+Arrow Up/Down** extends a contiguous range selection from a fixed anchor (the
    anchor is set on the last plain selection and stays fixed across a Shift-arrow sequence).
  - **Space** toggles the focused row's selection membership without moving focus.
  - **Delete/Backspace** removes every currently selected task (`removeTask()`, cascades
    through hierarchy exactly like the existing `removeTask` API); gated off when
    `readOnly: true` — navigation (Arrow/Space) stays active in read-only charts since it never
    mutates task data.
  - **ArrowLeft/ArrowRight/Enter** are explicitly no-ops in this pass (reserved for future
    horizontal/cell navigation).
  - Focus is re-resolved against a fresh row layout on every keydown (never a stale cached
    index), and clamps to a valid row if the previously focused task no longer exists (e.g.
    removed by other code between renders).

  The SVG renderer's root `<svg>` now carries `role="grid"` (was `role="img"`), with
  `aria-rowcount` and `aria-multiselectable="true"`. Each row carries `role="row"`,
  `aria-rowindex` (1-based), `data-task-id`, `aria-selected`, and a roving `tabindex`
  (`"0"` on exactly the focused row, `"-1"` on the rest — defaulting to the first row when no
  task has focus yet). Each row wraps a single `role="gridcell"` child (single-column v1).

  Adds a new keyboard-focus indicator: a separate `<rect class="fg-task__focus-ring">` sibling
  of the task bar, shown only while its ancestor row matches `:focus-visible`, styled via new
  `--fg-task-focus` / `--fg-task-focus-width` design tokens — visually distinct from both the
  existing selection `outline` and the critical-path `stroke-dasharray`, so all three signals
  can compose on the same task without collision. `exportSvg()` strips the now-meaningless
  `tabindex` attribute from exported markup while keeping the static ARIA structure intact.

  **Deviations from the original spec, called out explicitly:**
  - `KeyboardNavOptions.getTasks` reads the full `Task[]` (matching `enableClickSelect`'s real
    contract), not the spec's `{id, parentId}` duck-type sketch.
  - `KeyboardNavOptions` gained a `getSelection: () => readonly TaskId[]` field (needed to
    resolve the initial focused row when a selection already exists at mount time).
  - Shift+Arrow range-select is implemented via a new private `Gantt#commitKeyboardRangeSelect`
    adapter (not a signature change to the existing `#commitRangeSelect`, which callers already
    depend on taking a flat `TaskId[]` — used by Shift+click).

- a87302b: feat(core): selection module

  Add `select(id | id[])`, `selectAll()`, `deselect()`, `getSelection()` on `GanttInstance`,
  plus a `selection:changed` event. Selection is a headless `SelectionStore` (`Set<TaskId>` +
  signal, mirrors `TaskStore`/`DependencyStore`), reactive through the existing render effect —
  no framework coupling.

  Click-select is a new, independent interaction module (`enableClickSelect`,
  `interaction/selection.ts`) that does _not_ register through the shared `pointer-drag.ts`
  coordinator, since that coordinator ignores below-threshold presses and click-select needs
  exactly that case. It tracks its own pointerdown/pointerup pair against the same
  `DEFAULT_DRAG_THRESHOLD_PX` so a completed drag never also fires a click. Plain click
  replaces the selection; Ctrl/Cmd+click toggles; Shift+click range-selects between the last
  anchor and the clicked row; a click on empty canvas clears the selection. Hit-testing
  resolves the row wrapper (not just `.fg-task`), so clicking a task's label selects it the
  same as clicking its bar.

  Selecting a task recursively selects all of its descendants (and deselecting a parent
  recursively deselects them); `getSelection()`/`selection:changed` always report the full
  flattened set. `removeTask()` now prunes the selection so it never references a deleted task.

  The SVG renderer adds a `.fg-task--selected` class and a CSS `outline` (not `stroke`, so it
  never collides with the critical-path dashed-stroke a11y indicator on the same `<rect>`) plus
  a ", selected" suffix on the task's `aria-label`. Selection stays interactive under
  `readOnly: true` (unlike drag-move/drag-resize/drag-create-dep, which stay disabled) since it
  doesn't mutate task data.

- a88271f: feat(core): summary auto-rollup

  Add `computeRollup(tasks, calendar?)` to the compute layer: a pure, headless function that
  derives each parent's span, progress and working-hour duration from its children, returning a
  `ReadonlyMap<TaskId, RollupResult>` keyed only by tasks that actually have children. It never
  mutates the input — a caller decides whether to apply the rolled-up values, so a host that
  wants author-controlled summary dates keeps them.

  Rollup is bottom-up and recursive: a parent whose own children are parents aggregates their
  already-rolled-up values, not their authored fields. Authored `start`/`end`/`progress` on a
  task that has children are ignored by design; a summary bar that disagrees with its subtree is
  a data-entry bug, not a value to preserve. Leaves contribute their own normalized fields plus
  `resolveDuration`.

  Progress is **duration-weighted** (`sum(d_i * p_i) / sum(d_i)`), so an 80h task at 100% and a
  20h task at 0% rolls up to 0.8 rather than 0.5. When every child has zero duration (all
  milestones, `sum(d_i) == 0`) it falls back to the plain mean, which keeps all-milestone
  parents meaningful instead of dividing by zero. The result is clamped to 0..1 with `NaN`
  mapped to 0, so hostile child values (`NaN`, `+/-Infinity`, negative, > 1) can never produce a
  non-finite or out-of-range summary.

  Min/max of the child instants use `compareInstant`, never the sign of
  `differenceInWorkingHours`: two instants less than an hour apart, or both inside non-working
  time, are genuinely different yet that difference is exactly 0. Using it to order instants
  would silently pick the wrong bound.

  Cyclic and over-deep parent chains are rejected rather than looped over: the walk is bounded
  by a shared `MAX_HIERARCHY_DEPTH` (1000) and a `visiting` guard, and a final coverage pass
  visits tasks unreachable from any root, so a pure cycle (including a self-parent) still
  throws. The throw is a plain `Error`, matching `layoutRows` — `CyclicDependencyError` stays
  reserved for dependency-graph cycles. `MAX_HIERARCHY_DEPTH` moved to a new shared
  `compute/hierarchy.ts` because both `layoutRows` (render) and `computeRollup` (compute) need
  it and the compute layer may not import from `render/`; `renderer-base.ts` re-exports it, so
  every existing import path keeps working. It is distinct from `io/limits.ts`'s depth of 100,
  which bounds what an untrusted imported file may declare.

  `computeRollup` is exported from the barrel but referenced by nothing in the facade, so
  tree-shaking drops it from every size fixture: all five budgets are unchanged and still pass
  (hello-world 7.76 / with-io 12.73 / with-render 14.28 / with-render-interaction 18.55 /
  kitchen-sink 23.21 KiB).

  Renderer integration, a facade method, and CPM summary-row handling are deliberately out of
  scope for this change.

- 2c76e69: feat(core): basic SVG renderer (render layer)

  Add `createSvgRenderer(container, input, options?)` — the first render-layer surface. It
  paints tasks (bars by `TaskKind`, hierarchy indent, milestones), FS/SS/FF/SF dependency
  lines, a day grid with weekend/holiday shading, and critical-path highlighting into an
  `<svg class="fg-timeline">`. Returns a handle with `update()`/`setOptions()`/`destroy()`.

  Pure layout math (time-scale, row/bar/dependency geometry, grid columns) lives in
  `renderer-base.ts` — headless, testable without a DOM, and the shared seam a future Canvas
  renderer reuses. All date math calls back into the working-calendar/CPM compute layer.

  Security-hardened (this is the first time core renders untrusted host data to the DOM):
  `task.name` only via `createTextNode`, `task.color` through a strict full-match whitelist,
  `task.type`/`dependency.type` whitelisted before class interpolation, constant `<marker>`
  ids, bounded grid columns and hierarchy depth (DoS guards), and an ESLint rule banning
  HTML-string sinks (`innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`DOMParser`)
  in `render/`. Critical tasks are distinguished with a dashed stroke, not color alone (a11y).

  Adds `ViewMode`, `Density`, `TaskSchedule`-adjacent render types to the public surface.

- e2b4a28: Wire `Ctrl/Cmd+Z` (undo) and `Ctrl/Cmd+Shift+Z` (redo) into keyboard navigation. Both are gated
  by `readOnly` (mirroring the existing `Delete`/`Backspace` gate) and call `preventDefault()` when
  handled. No `Ctrl+Y` alternate binding. `gantt.undo()`/`gantt.redo()` themselves (shipped
  separately) are unaffected — this only adds the keyboard trigger. `KeyboardNavOptions` gains two
  new required callbacks, `onUndo`/`onRedo`, for hosts constructing `enableKeyboardNav` directly.
- a69b85e: Add undo/redo: `gantt.undo()`, `gantt.redo()`, `gantt.canUndo()`, `gantt.canRedo()`, and a
  `history:changed` event. A single drag that cascades dependent tasks, or a single multi-selection
  Delete, undoes/redoes as ONE step. New `GanttConfig.historyLimit` (default 100, ring-buffer
  eviction). `task:*`/`dependency:*` event payloads gain an additive, optional trailing `meta`
  argument (`{ source: 'undo' | 'redo' }`) so subscribers can distinguish a replayed mutation from a
  normal one — existing subscribers are unaffected. Actual `Ctrl+Z`/`Shift+Z` keyboard binding is a
  separate follow-up (the facade methods are usable programmatically today).
- 5ee6168: Wire `Ctrl + mouse wheel` (zoom in/out) into the interaction layer. New module
  `enableWheelZoom` attaches a single `wheel` listener to the mounted chart; a wheel event with
  `ctrlKey` held calls `preventDefault()` and steps the view one level toward `'day'`
  (`deltaY < 0`, scroll-up/pinch-out) or `'year'` (`deltaY > 0`, scroll-down/pinch-in) via the
  already-shipped `gantt.zoomIn()`/`gantt.zoomOut()`. A plain wheel event (no Ctrl) is
  completely untouched — normal page/container scrolling is unaffected. Not gated by `readOnly`
  (zoom mutates no store state, same posture as the existing Ctrl/Cmd+Plus/Minus keyboard
  binding). Deliberately does NOT also match `metaKey` (unlike the keyboard binding and
  click-select's Ctrl/Cmd pattern) — see spec-wheel-zoom.md §1 for the trackpad-pinch-vs-physical-
  gesture rationale. Registered with `{ passive: false }`, required for `preventDefault()` to
  actually suppress the browser's native Ctrl+wheel page-zoom (and macOS trackpad pinch-zoom,
  which the browser delivers as a synthetic Ctrl+wheel event).
- 95db331: Wire `Ctrl/Cmd + Plus` (zoom in) and `Ctrl/Cmd + Minus` (zoom out) into keyboard navigation.
  Matches `event.key === '+' || event.key === '='` for zoom-in (covers the common unshifted
  `Ctrl+=` keystroke, the literal Shift+`=` press, and Numpad `+`) and `event.key === '-'` for
  zoom-out (covers the unshifted main-row key and Numpad `-`); `Shift` state is not otherwise
  consulted. Unlike Delete/undo/redo, neither binding is gated by `readOnly` — zoom mutates no
  store state. Both call `preventDefault()` to suppress the browser's native page-zoom shortcut.
  `gantt.zoomIn()`/`gantt.zoomOut()` themselves (shipped separately, PR #25) are unaffected — this
  only adds the keyboard trigger. `KeyboardNavOptions` gains two new required callbacks,
  `onZoomIn`/`onZoomOut`, for hosts constructing `enableKeyboardNav` directly.
- 4632393: feat(core): runtime zoom / view-mode switching

  Add `zoomTo(mode)`, `zoomIn()`, `zoomOut()`, and `getViewMode()` on `GanttInstance`, plus a
  `viewport:changed` event (`{ viewMode }` payload) — the first real implementation of this
  previously-reserved event name.

  `zoomTo()` is headless-safe (works before `mount()` — state-only update, no DOM math
  attempted). When mounted, it preserves the visible date range: the date currently centered
  in the viewport stays centered after the repaint, computed via the existing
  `TimeScale.dateToX`/`xToDate` (already Temporal-backed — no new date math). Calling
  `zoomTo()` with the mode already active is a no-op (no event, no render); `zoomIn()`/
  `zoomOut()` clamp safely at the `'day'`/`'year'` boundary through the same no-op path. Not
  gated by `readOnly` (a view concern, not a data mutation) and not part of the undo/redo
  history. Throws on an invalid mode or after `destroy()`, mirroring `resizeTask`/
  `setProgress`'s validate-primitive-input posture.

  View-mode state now lives in a `Signal<ViewMode>` on the `Gantt` instance (read inside the
  existing reactive render effect), so a `zoomTo()` write triggers exactly the same
  store-revision-driven repaint path every other mutation already uses — no second, parallel
  render call path.

  `render/svg-renderer.ts`'s `LABEL_COLUMN_WIDTH` constant is now exported (via
  `render/index.ts` too) — needed to convert between the renderer's painted coordinate space
  and `TimeScale`'s content-only coordinate space when computing the scroll-anchor date.

### Patch Changes

- 9d8a42d: fix(core): window the Canvas renderer's hidden a11y grid layer instead of rebuilding it in full every render (#36)

  `canvas-renderer.ts`'s hidden ARIA `role="grid"` a11y layer (`a11yLayer`) used to tear down and
  rebuild one real DOM row (4 nodes: row/gridcell/label/task) per task, for **every** task, on
  every `render()` call — an O(taskCount) DOM-construction cost with no relation to what's visible
  or focused. At the Canvas auto-switch threshold (2000 tasks) this made a real `mount()` via
  Canvas ~33% _slower_ than a fair forced-SVG mount at the same task count, inverting the whole
  point of the auto-switch (`architecture.md`'s "Canvas fallback... task count > 2000" framing
  assumes Canvas is the faster path).

  The a11y layer's DOM construction is now windowed: only `2 * A11Y_WINDOW_OVERSCAN + 1` (101) rows
  are built, centered on the currently-focused row (`focusedTaskId`), instead of every row in the
  project. `aria-rowcount` still always reports the true, full row count — only DOM-node
  _construction_ is windowed, not the grid's reported size. `row.rowIndex`/`aria-rowindex` still
  reflect true row position, and the window is recentered on every render (which already fires
  after every focus-changing action — arrow keys, click, `focusedTaskId` prop change), so the
  roving-tabindex row and focus-restoration lookup always find their target. True scroll-viewport
  tracking (windowing by what's visually on screen rather than by focus) is out of scope — no such
  infra exists anywhere in this renderer; a focus-centered window with overscan is the direct,
  minimal fix for the O(taskCount) DOM-construction cost.

  **Prerequisite fix**: `selection.ts`'s Shift+click range-select (`collectRowRange`) used to query
  `handle.interactionRoot.querySelectorAll('[data-row-index]')` directly, which depended on every
  row in the clicked range having a real DOM node in the a11y layer — incompatible with any windowed
  a11y layer the moment a Shift+click range exceeds the window. Fixed by computing the range purely
  from `layoutRows()` instead (mirrors the precedent already set by `gantt.ts`'s
  `#commitKeyboardRangeSelect`, which does the same for the keyboard Shift+Arrow range-select),
  removing the DOM dependency entirely — behavior is unchanged in SVG mode (whose DOM already
  reflects `layoutRows()` 1:1) and now also correct in windowed-Canvas mode. `SelectionOptions` gained
  a required `density` field to support this.

  ## Real-browser performance re-verification (spec-canvas-auto-switch.md §9.4c)

  Re-ran `tests/performance/canvas-mount.spec.ts`'s calibration methodology (20 samples per case,
  genuine cold `gantt.mount()` on a freshly-navigated page, real Chromium) after this fix:

  | Case                                                                 | n   | median    | p75       | min       | max       | committed budget    |
  | -------------------------------------------------------------------- | --- | --------- | --------- | --------- | --------- | ------------------- |
  | taskCount=2000, SVG (at threshold) — unaffected by this fix          | 20  | 2674.9ms  | 2728.6ms  | 2573.5ms  | 2824.0ms  | 5000ms (unchanged)  |
  | taskCount=2001, Canvas (just over threshold)                         | 20  | 1228.6ms  | 1236.7ms  | 1198.8ms  | 1253.9ms  | 2300ms (was 4600ms) |
  | taskCount=2001, forced-SVG comparative path — unaffected by this fix | 20  | 1831.3ms  | 1843.3ms  | 1747.7ms  | 1940.4ms  | 3400ms (was 3500ms) |
  | taskCount=5000 (SVG-via-dimension-fallback, unrelated to this fix)   | 20  | 6543.9ms  | 6571.7ms  | 6465.9ms  | 6620.6ms  | 12000ms (unchanged) |
  | taskCount=10000 (SVG-via-dimension-fallback, unrelated to this fix)  | 10  | 12916.9ms | 13001.0ms | 12562.8ms | 13242.9ms | 26500ms (unchanged) |

  The comparative assertion (`tests/performance/canvas-mount.spec.ts`, spec §9.4c) now asserts
  `canvasMs < svgForcedMs` — the spec's originally-intended direction — reversing Ticket 3's
  original finding (Canvas ~1.3x slower). The two 20-sample distributions don't even overlap
  (Canvas max 1253.9ms < forced-SVG min 1747.7ms), so this is not a borderline flip.

  ## Tests
  - `packages/core/tests/unit/canvas-renderer.test.ts`: new `hidden ARIA layer — windowing (issue
#36)` suite — fewer DOM rows than `taskCount`, `aria-rowcount` still reports the full count, a
    row far outside the window is absent from the DOM, window clamping at both ends of the row
    list, window relocation (+ focus restoration) on a large `focusedTaskId` jump, and safe
    degradation to zero rows.
  - `packages/core/tests/unit/selection.test.ts`: new regression test — a Canvas-mode Shift+click
    spanning 396 rows (anchor row 5, target row 400), far wider than the 101-row a11y window, still
    fires `onRangeSelect` with every id in the full range. Updated the 3 existing `enableClickSelect`
    call sites for the new `density` option.

- d4f26e7: fix(core): Canvas renderer no longer silently blanks on oversized bitmaps

  `createCanvasRenderer()` sized the `<canvas>` backing-store bitmap directly from the full,
  unclipped row count and time-range width with no check against a browser's real per-axis
  `<canvas>` size ceiling. Once the computed physical (post-`devicePixelRatio`) `canvas.width`/
  `canvas.height` exceeded 65,535px, every subsequent draw call silently no-op'd — the chart
  rendered completely blank, with no thrown error anywhere. This was reachable at surprisingly
  low row counts on HiDPI/Retina displays (`devicePixelRatio = 2`): as few as ~1,023 rows at
  default density, below the ≥2,000-task threshold `architecture.md` mandates for the (not yet
  wired) Canvas auto-switch.

  `render()` now computes the physical width/height up front and throws a new, structured
  `CanvasDimensionExceededError` (exported alongside the new `MAX_CANVAS_DIMENSION_PX = 65_535`
  constant) before any canvas/DOM mutation whenever either axis would exceed the limit — no
  margin subtracted, since the constant already matches Chromium's real, current ceiling exactly
  (this repo's only CI-tested browser engine; Safari/WebKit's differently-shaped, area-based
  limit is a known, explicitly out-of-scope residual risk, not addressed here). `update()`/
  `setOptions()` roll back the handle's entire render-derived state (input, options, and
  `getTimeScale()`'s time scale) atomically on any error `render()` throws — not just the new
  dimension guard, also e.g. `renderer-base.ts`'s existing grid-column overflow guard — so the
  handle's exposed state always reflects the last successful frame, never a half-applied one.

  This module is still internal/unwired (Ticket 1 of `.claude/work/plan-canvas-renderer.md`,
  merged via PR #31) — no public API surface change, zero behavioral impact on any real consumer
  today. Flagged as a hard requirement for the not-yet-built Ticket 3 (auto-switch wiring): it
  must catch `CanvasDimensionExceededError` specifically and fall back to `createSvgRenderer()`
  rather than letting it propagate out of `mount()`, or the ≥2,000-task Canvas auto-switch would
  be unsafe for a real slice of HiDPI-display users.

- f3f107a: fix(core): Canvas mode is no longer structurally unreachable for large flat projects (#37)

  `createCanvasRenderer()` sized the `<canvas>` backing-store bitmap's height directly from the
  full, unclipped row count (`headerHeight + rowCount * rowHeight`), checked against the
  `CanvasDimensionExceededError` guard added by the prior row-limit fix. That guard was correct,
  but it meant any flat (no-collapse) project past ~2,047 rows at default density (fewer on
  HiDPI displays) could never mount via Canvas at all — `mount()`'s auto-switch would pick
  Canvas past its own `>2000`-task threshold, immediately hit the dimension guard, and silently
  fall back to SVG, defeating the entire point of the Canvas fallback existing.

  `createCanvasRenderer()` now binds the canvas's physical height to a fixed, host-configurable
  viewport (`resolveViewportHeightPx()`, default 600px, `GanttConfig.canvasViewportHeight` /
  `CanvasRendererOptions.viewportHeight` to override) instead of the full content height.
  `container` becomes the real scroll viewport (`overflowY: auto`, sized to the resolved
  viewport height); a zero-content spacer element gives it a real `scrollHeight` matching the
  full, unbounded row count. Both the canvas bitmap and the hidden ARIA `role="grid"` layer
  (issue #36) now materialize only the row band that intersects the current scroll position
  (`computeVisibleWindow()`, 20-row overscan on each side) rather than either the full row count
  or a focus-centered window — cost no longer scales with total row count at all, so a
  10,000-row flat project mounts via Canvas exactly as cheaply as a 2,001-row one.
  `ensureFocusedRowVisible()` keeps keyboard navigation (ArrowUp/ArrowDown past the edge of the
  current window) scrolled to the newly focused row automatically, gated to only fire when the
  resolved focused task actually changes between renders — an unconditional version of this
  found during testing would otherwise undo any plain user scroll (mouse wheel, scrollbar drag)
  on the very next repaint, since a just-mounted chart's focus defaults to row 0.

  A second, independent bug was found and fixed in the same change: the hidden a11y layer's
  `position: sticky` pinning (needed so it stays reachable at the container's visible top-left
  regardless of scroll) only works once the element's own natural, pre-scroll flow position has
  already been reached — the a11y layer was being inserted into `container` AFTER the
  zero-content spacer, so its natural offset sat near the very bottom of the (often
  tens-of-thousands-of-pixels-tall) content instead of near the top. A bare `Tab` press (or any
  `.focus()` call without `preventScroll`) would trigger the browser's native scroll-into-view
  behavior, yanking `container.scrollTop` almost to the bottom just to reach the tabindex="0"
  row — which then changed which rows the very next render materialized, dropping focus back to
  `<body>` entirely. Fixed by inserting the a11y layer before the canvas element (natural offset
  ~0), matching the canvas element's own existing placement.

  Real-Chromium mount budgets (`tests/performance/canvas-mount.spec.ts`, `?taskCount=N` via
  `examples/plain-html-demo/canvas-mount-perf-harness.html`): 5,000 flat rows mount via Canvas in
  ~4.1s (budget 4.2s), 10,000 rows in ~6.8s (budget 8s) — both now genuinely successful Canvas
  mounts (`data-renderer="canvas"`, no `data-canvas-fallback-reason`), previously impossible.
  Canvas mount is also now consistently faster than a fair forced-SVG mount at the same task
  count (this ticket's own prior a11y-layer DOM-node-count fix, issue #36, already improved that
  comparison; this fix removes the remaining row-count-scaling cost entirely).

  `position: sticky`'s correctness (both for the canvas and the a11y layer, across scroll and
  keyboard navigation) is empirically re-verified by a new Playwright a11y test and a new visual-
  regression snapshot at 5,000 rows mid-scroll, in addition to unit coverage for
  `resolveViewportHeightPx()`, `computeVisibleWindow()`, and `ensureFocusedRowVisible()`.

- 1ca8a67: fix(core): guard against WebKit's stricter Canvas backing-store area limit

  The prior fix (`canvas-row-limit-fix.md`) added `MAX_CANVAS_DIMENSION_PX = 65_535` as a
  per-axis guard matching Chromium's real ceiling, but explicitly flagged Safari/WebKit's
  differently-shaped limit as an out-of-scope residual risk. This change closes that gap.

  Empirical testing against a real WebKit engine (via Playwright) found:
  - **Failure mode matches Chromium**: exceeding the limit silently no-ops every draw call
    rather than throwing — same class of bug, not a crash.
  - **A reproducible, independent per-axis cap exists (~4,194,305px)**, but it is strictly
    dominated by the pre-existing, engine-agnostic 65,535px per-axis check that already runs
    for every engine first — WebKit never reaches its own per-axis ceiling before Chromium's
    check already would have caught it. No separate per-axis constant was added for this reason.
  - **The area ceiling is not a stable constant** — it degrades under memory pressure across
    runs/aspect ratios, so rather than chase a moving empirical maximum, `render()` now enforces
    a conservative constant, `MAX_CANVAS_AREA_PX_WEBKIT = 16_777_216` (4096×4096), leaving
    meaningful headroom below every observed real ceiling.

  `CanvasDimensionExceededError.axis` is widened from `'width' | 'height'` to
  `'width' | 'height' | 'area'`, with new optional `physicalWidth`/`physicalHeight` fields
  populated only when `axis === 'area'`. `render()` runs a new `isWebKitEngine()`
  (`navigator.userAgent` sniff, Option A per `.claude/work/spec-canvas-webkit-dimension-limit.md`)
  check strictly _after_ the existing, unchanged Chromium width/height checks, and the WebKit
  area check only ever adds restriction — a Chromium (or any non-WebKit) user agent can never
  become more restrictive than the previously-shipped behavior.

  Like the sibling fix, this module remains internal/unwired (no public API surface change,
  zero behavioral impact on any real consumer today). The same Ticket 3 auto-switch requirement
  applies: it must catch `CanvasDimensionExceededError` (any axis) and fall back to
  `createSvgRenderer()`.

- 078ba05: fix(core): don't throw when a mounted Gantt transitions from 0 to 1 task

  `Gantt#renderNow` called `handle.update()` and `handle.setOptions()` (which each trigger an
  independent synchronous `render()`) in an order that briefly exposed an empty task list with
  no `timeRange` set, making the renderer's `deriveTimeRange()` throw
  (`tasks must not be empty`) when a mounted chart went from 0 → 1 task (e.g.
  `createGantt({}).mount(el)` then `addTask(...)`). The two calls are now ordered by transition
  direction so that "empty tasks + unset timeRange" is never observed. Adds 0→1 and N→0→1
  regression tests.
