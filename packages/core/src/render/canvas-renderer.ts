// Canvas renderer — static paint layer + hidden ARIA a11y layer (spec-canvas-renderer-
// ticket1.md, spec-canvas-renderer-ticket2.md; Tickets 1+2 of `.claude/work/plan-canvas-
// renderer.md`'s 3-ticket breakdown). Mirrors `svg-renderer.ts`'s structure and visual
// feature set, but paints via `CanvasRenderingContext2D` primitives (`fillRect`/`roundRect`/
// `moveTo`+`lineTo`+`stroke`/`fillText`/`setLineDash`) instead of `document.createElementNS`.
//
// **THIS MODULE IS STILL INERT AND UNWIRED (Ticket 2, same posture as Ticket 1).** It is not
// re-exported from `render/index.ts` or the public barrel (`src/index.ts`), not referenced
// from `gantt.ts`, and adds no new `tsup`/`package.json` entry — it costs the default build
// ZERO bytes (verified: nothing in the module graph reachable from `src/index.ts` references
// this file). Ticket 3 (auto-switch wiring into `mount()` via a dynamic `import()`) is a
// separate, future change.
//
// **ACCESSIBILITY — Ticket 2 closes the gap Ticket 1 explicitly flagged.** A hidden
// (offscreen, but focusable/AT-reachable) `role="grid"` DOM layer (`a11yLayer`, §5 in the
// ticket-2 spec) is constructed once at setup and rebuilt on every `render()`, mirroring
// `svg-renderer.ts`'s `renderRows()` attribute-for-attribute PER ROW (`role="row"`/
// `role="gridcell"`/`aria-selected`/roving `tabindex`/per-task `aria-label`) — i.e. the markup
// SHAPE of any one row is identical between the two renderers. The ROW COUNT built into the DOM
// is NOT full parity, though: unlike `svg-renderer.ts` (which renders every row's real visible
// DOM unconditionally), this layer is WINDOWED — only `computeVisibleWindow()`'s row range (±
// `CANVAS_VIRTUALIZATION_OVERSCAN_ROWS`) is rebuilt every render (spec-canvas-row-
// virtualization.md §5.1, fix #37). This SUPERSEDES issue #36/PR #38's original windowing
// mechanism (`A11Y_WINDOW_OVERSCAN`-rows centered on `focusedTaskId`'s row) now that a real
// scroll viewport exists: the a11y DOM window is now the ACTUAL visible row range (the same one
// the paint pass below uses — one shared window per render, not two independently-computed
// ones), not a focus-position stand-in. #36's own goal (bounded, not-O(taskCount) DOM
// construction per render, since an unbounded full-row-count rebuild made Canvas mount SLOWER
// than SVG at the very task counts (2000+) the Canvas auto-switch exists to speed up) is
// preserved by construction — see §6 of that spec for the full "supersedes, does not regress"
// reasoning. `aria-rowcount` on `a11yLayer` still always reports the true, FULL row count — only
// DOM-node construction is windowed, not the grid's reported size. The visible `<canvas>` itself
// is `aria-hidden="true"` — Ticket 1's `role="img"` stopgap is superseded, not layered on top
// of, since exposing both would double-announce the same data to a screen reader. Click-select
// (`hitTestRow()`, §7) and a `focusin`/`focusout`-driven on-canvas focus ring (§8) bring Canvas
// mode to full keyboard+mouse+screen-reader parity with SVG mode. Drag-move/drag-resize/
// drag-create-dep attach later via `attachDrag()` (see `canvas-drag.ts`).
//
// **PINNED LABEL COLUMN (spec-canvas-sticky-label-column.md).** The row labels, toggles, label
// divider and top-left corner live on a SECOND, narrow (`labelColumnWidth` wide) canvas,
// `canvas.fg-timeline-canvas-labels`: opaque, `position: sticky` top + inline-start, and
// `pointer-events: none`, so the compositor pins it on horizontal scroll (a column painted into the
// scrolling bitmap would slide for a frame and snap back) and every listener stays on the chart
// canvas. The drag overlay is created later and lands BETWEEN the two, so ghosts and handles pass
// under the column. Because nothing in `renderPixels()` reads `scrollLeft`, a horizontal-only
// scroll no longer repaints at all (see the frame callback in `createCanvasRenderer`).
//
// **ROW VIRTUALIZATION (fix #37, spec-canvas-row-virtualization.md).** The `<canvas>` backing
// store is no longer sized to the FULL content (`totalWidth x totalHeight`) — it is sized to a
// small, bounded, host-controlled viewport (`resolvedViewportHeightPx`, default 600px via
// `CanvasRendererOptions.viewportHeight`), made `position: sticky` inside `container`, which
// itself becomes the real vertical scroll viewport (`container.style.height`/`overflowY =
// 'auto'`, set unconditionally — a deliberate, documented Canvas-mode-only mount() contract
// change, see that spec's §4.1). A `.fg-timeline-canvas-spacer` div gives `container` a real
// `scrollHeight` beyond the bounded canvas. On every scroll/resize frame (rAF-throttled), only
// the row window currently in (or near) view is repainted — this is what actually breaks the
// `bodyHeight = rows.length * rowHeight` -> `MAX_CANVAS_DIMENSION_PX` dependency that made
// Canvas structurally unreachable above ~2,047 rows; it now works identically at 10,000 rows as
// at 100. `layoutRows()` itself is untouched (still full, pure, unwindowed) — windowing is
// entirely a renderer-layer paint/DOM-construction concern.
//
// SECURITY (security.md, spec §6/§9 — read before touching this file): `task.name` is the
// only free-form string painted/rendered in v1. On the bitmap it is passed ONLY as the
// literal first argument to `ctx.fillText(text, x, y)` — `fillText` paints pixels, it cannot
// be interpreted as markup/code, so this is injection-safe by construction. It is NEVER
// concatenated into `ctx.font` or any other property string; `ctx.font` is assigned only from
// a fixed, compile-time-constant string. In the hidden a11y layer, `task.name` reaches the DOM
// ONLY via `labelEl.textContent`, never `innerHTML`, never a template string assembled into
// markup — same posture as `svg-renderer.ts`'s `document.createTextNode`. `buildTaskAriaLabel`
// output reaches the DOM ONLY via `setAttribute('aria-label', ...)`, which never interprets
// its value as markup. `task.color` is only ever used after `validateTaskColor()` (from
// `renderer-base.ts`) accepts it — its return value, or a hardcoded/token-resolved default, is
// the ONLY thing ever assigned to `ctx.fillStyle`/`ctx.strokeStyle` for a task-colored element;
// the raw `task.color` string never reaches a Canvas API call, and is never read anywhere in
// the hidden a11y layer's code (the focus ring's color comes from a validated design token,
// not task data). This file NEVER calls `ctx.createPattern()`/`ctx.createLinearGradient()`/
// `ctx.createRadialGradient()` anywhere — `fillStyle`/`strokeStyle` are only ever assigned a
// plain string (a compile-time-constant fallback or `validateTaskColor`'s output), so the
// pattern/gradient injection vector security.md flags is closed by construction, not merely
// by validation discipline. `canvas.getContext('2d')` returning `null` throws synchronously
// rather than silently no-op'ing (a confusing "nothing rendered, no error" state is itself a
// defensive-programming failure mode security.md's "reject rather than best-effort" principle
// argues against). Focus-restoration `querySelector` interpolation applies `cssEscapeAttr()`
// to `focusedTaskId` before building the attribute-selector string (same defense-in-depth
// `svg-renderer.ts` already applies).
//
// MODULE-ISOLATION RULE (spec §2.1): this file must NEVER statically import anything from
// `svg-renderer.ts` — not even a pure numeric constant. This is deliberate: Ticket 3 will
// `import()` this file as a separate chunk specifically so a large-project host downloads
// Canvas code without SVG code; importing even one binding from `svg-renderer.ts` would drag
// the entire SVG paint module into that chunk, defeating the whole reason the split exists.
// A handful of small layout constants are therefore intentionally DUPLICATED locally below
// (see §5.1) rather than imported — kept in sync BY HAND with `svg-renderer.ts`'s
// identically-named constants. `buildTaskAriaLabel`/`isKnownTaskKind` ARE imported — but from
// `renderer-base.ts`, the shared DOM-free seam BOTH renderer files already depend on, never
// from `svg-renderer.ts` itself — the isolation rule is about the two renderer files never
// importing from EACH OTHER, not about avoiding all shared code.
// The one deliberate link is DEPENDENCY INJECTION: `createCanvasRenderer`'s optional 4th parameter
// (`svgFactory`) receives `createSvgRenderer` from `render/mixin.ts` so Canvas-mode `exportSvg()`
// can build a throwaway SVG. This file still never imports `svg-renderer.ts` at runtime.
import { getTemporal } from '../internal/temporal.js';
import { DEFAULT_CALENDAR, normalizeDate } from '../compute/working-calendar.js';
import {
  ROW_HEIGHT,
  TOGGLE_GLYPH_SIZE_PX,
  TOGGLE_GLYPH_GUTTER_PX,
  createTimeScale,
  computeGridColumns,
  computeHeaderTiers,
  deriveTimeRange,
  layoutDependencyPath,
  layoutRows,
  rovingIndex,
  isTreeLayout,
  layoutTaskBar,
  progressFillWidth,
  todayLineX,
  validateTaskColor,
  isKnownTaskKind,
  isKnownDependencyType,
  buildTaskAriaLabel,
  retainDateLabels,
  type GanttMessages,
  type GridColumn,
  type HeaderTiers,
  type RolledUpRow,
  type RowLayout,
  type TaskBarLayout,
  type TimeScale,
} from './renderer-base.js';
import type { PointerDragController } from '../interaction/pointer-drag.js';
import { applyMirror, fillTextAt, layoutX, makePin, pinnedDistance } from './canvas-mirror.js';
import type { BarHit, InteractiveRendererHandle } from './interactive-renderer-handle.js';
import {
  createCanvasDrag,
  insideBar,
  locateRow,
  type CanvasDrag,
  type CanvasDragHost,
  type CanvasDragCallbacks,
  type DragView,
} from './canvas-drag.js';
// Type-only (erased): the runtime isolation rule above still holds — the SVG renderer reaches
// this file only through the injected `CanvasSvgFactory`, never an import.
import type { SvgRendererHandle, SvgRendererInput, SvgRendererOptions } from './svg-renderer.js';
import type {
  CriticalPathResult,
  DateInput,
  Density,
  Dependency,
  Task,
  TaskId,
  ViewMode,
  WorkingCalendar,
} from '../types.js';

export interface CanvasRendererInput {
  /** Same contract as `SvgRendererInput.rev`: equal tokens reuse the cached layout. */
  readonly rev?: number;
  readonly tasks: readonly Task[];
  readonly dependencies: readonly Dependency[];
  /** Optional — output of `computeCriticalPath()` called by the caller. `undefined` =
   *  no task painted as critical. */
  readonly criticalPath?: CriticalPathResult;
  /** Default `DEFAULT_CALENDAR` — used to shade weekend/holiday columns. */
  readonly calendar?: WorkingCalendar;
  /** Optional — ids currently selected (already the FULL flattened set, descendants
   *  included). `undefined`/omitted = nothing selected. */
  readonly selectedTaskIds?: readonly TaskId[];
  /**
   * (Ticket 2). Mirrors `SvgRendererInput.focusedTaskId` field-for-field, including its
   * fallback semantics: `undefined` = no keyboard interaction has happened yet, and `render()`
   * falls back to the first row so the hidden grid remains exactly one native Tab stop even
   * before any arrow key has been pressed. Drives THREE things: the roving-tabindex assignment
   * on hidden-layer rows, the DOM focus-restoration target after a rebuild, and the on-canvas
   * focus ring's target row.
   */
  readonly focusedTaskId?: TaskId | undefined;
  /** Optional — ids currently collapsed (spec-collapse-expand.md §6.3). `undefined`/omitted
   *  = nothing collapsed. Mirrors `SvgRendererInput.collapsedIds` field-for-field. Threaded
   *  into BOTH `layoutRows()` call sites this file makes (`renderPixels()`'s paint pass and
   *  `hitTestRow()`'s independent call) — updating only one would make hit-testing and the
   *  paint pass disagree about which rows exist. */
  readonly collapsedIds?: ReadonlySet<TaskId>;
  /** Optional — output of `computeRollup()`. Mirrors `SvgRendererInput.rollup` field-for-field:
   *  a parent row with an entry is painted at its aggregate span and announces its aggregate
   *  progress. `undefined`/omitted = no rollup, identical to the pre-B2 behavior
   *  (spec-summary-rollup.md Ticket B2). */
  readonly rollup?: ReadonlyMap<TaskId, RolledUpRow>;
}

/**
 * Painter `withGrid()` hands the Canvas renderer (through `CanvasRendererOptions.grid`) to draw the
 * pinned grid columns on the label canvas. It lives in its own lazy chunk (`grid/canvas-grid.ts`); this
 * renderer only calls it. Every x is in LAYOUT space (distance from the inline-start edge), so the
 * label canvas's RTL mirror applies to it unchanged. Internal: not exported from a package entry.
 */
export interface CanvasGridPainter {
  /** Width (px) of the name column: the toggle hit zone and the label clip end there. */
  readonly nameWidth: number;
  /** How many columns are painted now (`aria-colcount`). */
  readonly colCount: number;
  /** The name cell's text for `row`, already cut with an ellipsis to the name column. */
  nameText(row: RowLayout): string;
  /** The header band, the column headers and the full-height column dividers; `height` is the canvas's.
   *  `focusColumn` is the id of the keyboard-focused column header, which gets a focus ring. */
  paintHeader(ctx: CanvasRenderingContext2D, height: number, tokens: DesignTokens, focusColumn?: string): void;
  /** The focus ring of the keyboard-focused cell: column `col` (0-based) of the row whose top is at `y`. */
  paintCell(ctx: CanvasRenderingContext2D, y: number, rowHeight: number, col: number, tokens: DesignTokens): void;
  /** The sub-column cells (every column but `name`) of the row whose top is at `y`. */
  paintRow(ctx: CanvasRenderingContext2D, row: RowLayout, y: number, rowHeight: number, tokens: DesignTokens): void;
  /** Prepends the `columnheader` row to the hidden a11y layer. */
  appendHeader(layer: HTMLElement): void;
  /** Gives the row's name cell `aria-colindex=1` and appends one `gridcell` per other column. */
  appendCells(rowEl: HTMLElement, row: RowLayout): void;
  /** The column id under a label-column x, or undefined past the last column. */
  columnAt(x: number): string | undefined;
}

export interface CanvasRendererOptions {
  readonly viewMode?: ViewMode; // default 'week'
  readonly density?: Density; // default 'default'
  /** Visible date range. Omitted → inferred from min(start)..max(end) of `tasks` + padding. */
  readonly timeRange?: { readonly start: DateInput; readonly end: DateInput };
  /** Locale for date labels (Temporal + Intl formatting). Default 'en'. */
  readonly locale?: string;
  /** Width (px) of the left label column. Default `LABEL_COLUMN_WIDTH` (160). Set by
   *  `withResponsive()` from `@fluxgantt/core/responsive` to narrow the column on a small
   *  viewport; a non-finite or negative value falls back to the default rather than painting
   *  `NaN` geometry. Mirrors `SvgRendererOptions.labelColumnWidth` exactly — the two renderers
   *  must agree, since `render/mixin.ts` pushes the same value into whichever one is live. */
  readonly labelColumnWidth?: number;
  /** `aria-label` for the hidden a11y layer's `role="grid"` root. Default `'Gantt chart'`. The
   *  visible `<canvas>` itself carries no `aria-label` (it is `aria-hidden`, Ticket 2). */
  readonly ariaLabel?: string;
  /** Host-supplied accessible-name builders (spec §6.3 i18n scaffold). Omitted → the built-in
   *  English sentences. Only `taskLabel` is consulted by this renderer today. */
  readonly messages?: GanttMessages;
  /**
   * (fix #37, spec-canvas-row-virtualization.md §2/§4.2). Bounds the `<canvas>` backing
   * store's PHYSICAL height and `container`'s visible scroll-viewport height — the canvas no
   * longer grows with the total row count (that was the root cause of #37: Canvas mode was
   * structurally unreachable above ~2,047 rows, since a full-content-height backing store hits
   * `MAX_CANVAS_DIMENSION_PX` well before any realistically large flat project does). Default
   * `DEFAULT_VIEWPORT_HEIGHT_PX` (600px) when omitted, `undefined`, non-finite, or `<= 0`.
   * Clamped up to at least `MIN_VIEWPORT_HEIGHT_PX` (one header + one row) regardless of what
   * is requested — a caller-provided value too small to show a single row is not honored
   * literally. Mounting into `container` ALWAYS sets `container.style.height`/`overflowY =
   * 'auto'` unconditionally in Canvas mode (a deliberate, documented mount()-contract change —
   * see that spec's §4.1) — this is NOT applied in SVG mode, which has no such constraint.
   */
  readonly viewportHeight?: number;
  /** Paint mirrored: earliest date at the right, label column at the right, upright glyphs. Set
   *  only by `withRtl`; also read by `export-canvas-png.ts` through `getRenderState()`. */
  readonly rtl?: boolean;
  /** Grid-column painter, set by `withGrid()`; absent = the plain label column. */
  readonly grid?: CanvasGridPainter;
  // NOTE: no `showLinkHandles` — Canvas never paints connector handles on the main bitmap. When a
  // drag is attached they are drawn on the interaction overlay only (hovered / selected bars).
}

export interface CanvasRendererHandle extends InteractiveRendererHandle {
  /** Root `<canvas class="fg-timeline-canvas">` created and appended into `container`.
   *  Deliberately a DIFFERENT block class than SVG's `.fg-timeline` (not a modifier of it)
   *  so the two can coexist in a DOM/CSS sense without rule bleed. */
  readonly canvas: HTMLCanvasElement;
  readonly container: HTMLElement;
  /** Full repaint (no diff — same v1 posture as `SvgRendererHandle.update`) with new input.
   *  Throws `CanvasDimensionExceededError` if the resulting canvas would exceed the
   *  browser's real backing-store limit (see `MAX_CANVAS_DIMENSION_PX`), or propagates any
   *  other error `render()` raises (e.g. `renderer-base.ts`'s `MAX_GRID_COLUMNS` guard) — on
   *  ANY such throw, every piece of state this handle exposes (the canvas bitmap, the input/
   *  options this call would have applied, and `getTimeScale()`) is rolled back atomically
   *  to the last successful render, as if the call never happened. The optional `options` are
   *  merged exactly like `setOptions()` BEFORE the single repaint, so a caller changing input
   *  and options together pays one render, and the rollback above covers both. */
  update(input: CanvasRendererInput, options?: Partial<CanvasRendererOptions>): void;
  /** Change viewMode/density/timeRange/locale/ariaLabel and repaint with the last input.
   *  Throws `CanvasDimensionExceededError` if the resulting canvas would exceed the
   *  browser's real backing-store limit (see `MAX_CANVAS_DIMENSION_PX`), or propagates any
   *  other error `render()` raises — on ANY such throw, every piece of state this handle
   *  exposes (the canvas bitmap, the input/options this call would have applied, and
   *  `getTimeScale()`) is rolled back atomically to the last successful render, as if the
   *  call never happened. */
  setOptions(options: Partial<CanvasRendererOptions>): void;
  /** Removes the canvas element AND the hidden a11y layer from `container`. `update()`/
   *  `setOptions()` after `destroy()` are a no-op — same contract as `SvgRendererHandle.destroy`. */
  destroy(): void;
  /**
   * Hands the container to another renderer once the current call stack has unwound (`remount`
   * destroys this handle and mounts into the same element), keeping keyboard focus in the chart.
   * A no-op unless `error` is a `CanvasDimensionExceededError`, or if this handle is destroyed first.
   */
  swap(error: unknown, remount: (container: HTMLElement) => void): void;
  /** Same contract as `SvgRendererHandle.getTimeScale()` — `TimeScale` of the most recent
   *  **successful** render. */
  getTimeScale(): TimeScale;
  /** Same contract as `SvgRendererHandle.getLabelColumnWidth()` — the label-column width (px)
   *  the most recent **successful** render actually painted with. */
  getLabelColumnWidth(): number;
  /**
   * (Ticket 2). Root of the offscreen (visually hidden, `role="grid"`) DOM subtree
   * `enableKeyboardNav` attaches its `keydown` listener to and both interaction modules query
   * via the renderer-agnostic `[data-row-index]`/`[data-task-id]` attribute contract (NOT class
   * names — this layer's rows/cells/task elements use their own `fg-timeline-canvas__*` classes,
   * deliberately distinct from SVG's `.fg-timeline__row`/`.fg-task`, so host/theme CSS targeting
   * the real visible SVG chart can never accidentally match this offscreen layer). See the
   * hidden-layer construction below for its exact structure/attribute contract.
   * Always a real, attached `HTMLElement` — never `undefined`, built synchronously inside
   * `createCanvasRenderer()`, before this handle is ever returned.
   */
  readonly interactionRoot: HTMLElement;
  /**
   * (Ticket 2). Same node as `canvas` — the element real pointer events actually land on.
   * `enableClickSelect` attaches its `pointerdown` listener here, not to `interactionRoot`
   * (which is never under the user's cursor).
   */
  readonly pointerEventTarget: HTMLCanvasElement;
  /**
   * (Ticket 2). Resolves a client-space pointer coordinate to the task row it falls inside, in
   * the same logical/CSS-pixel coordinate space `layoutRows()`/`paintRows()` already use
   * internally. Returns `undefined` for header-band clicks, out-of-canvas clicks, or clicks
   * below the last row (all treated as "empty space", matching SVG's `resolveRowHitDom()`
   * returning `undefined` for the same cases). Row-band-wide (not bar/label-precise) —
   * deliberate v1 UX design (bigger, simpler click target), documented divergence from SVG.
   */
  /** `hitToggle` (spec-collapse-expand.md §6.3) is `true` iff the hit fell inside the toggle
   *  glyph's reserved gutter for that row AND the row `hasChildren` — computed purely from the
   *  already-known row's `x` origin, no new state. */
  hitTestRow(
    clientX: number,
    clientY: number,
  ): { taskId: TaskId; rowIndex: number; hitToggle: boolean; onBar: boolean; onLabel: boolean; columnId?: string } | undefined;
  /** Always present on a Canvas handle (the pointer-drag coordinator's Canvas discriminator), but
   *  returns `undefined` until `attachDrag()` has run and after its disposer. */
  hitTestBar(clientX: number, clientY: number, pointerType?: string): BarHit | undefined;
  /**
   * Wires drag-move / drag-resize / drag-create-dependency onto the shared pointer-drag
   * coordinator (`wiring.register`), with an overlay-canvas ghost preview. Called by
   * `withInteraction()` for a non-`readOnly` chart. The disposer is idempotent. Calling it again
   * replaces the previous attachment.
   */
  attachDrag(controller: PointerDragController, callbacks: CanvasDragCallbacks): () => void;
  /** Client-space anchor of the painted row `rowIndex` (see `InteractiveRendererHandle`). */
  getRowAnchor(rowIndex: number): { clientX: number; clientY: number };
  /** The input/options of the most recent SUCCESSFUL render (failed renders roll back), i.e.
   *  exactly what is on screen. Export reads density/viewMode/etc. from here, never from
   *  `GanttConfig`, because `setDensity()` and `withResponsive` change them at runtime. */
  getRenderState(): CanvasRenderState;
  /** Builds a throwaway, UN-windowed SVG renderer from the painted state inside a hidden 0x0
   *  host, for `exportSvg()`. The caller serializes `svg` then calls `dispose()` (idempotent) —
   *  all in one synchronous task. Throws when no `svgFactory` was injected or the task count
   *  exceeds `MAX_CANVAS_EXPORT_ROWS`. */
  createExportSvg(): CanvasExportSvgSource;
}

/** Injected by `render/mixin.ts` so this chunk can build an SVG for `exportSvg()` without
 *  importing `svg-renderer.ts` (module-isolation rule). */
export type CanvasSvgFactory = (
  container: HTMLElement,
  input: SvgRendererInput,
  options?: SvgRendererOptions,
) => SvgRendererHandle;

export interface CanvasRenderState {
  readonly input: CanvasRendererInput;
  readonly options: CanvasRendererOptions;
}

export interface CanvasExportSvgSource {
  readonly svg: SVGSVGElement;
  /** Destroys the throwaway renderer and removes the hidden host. Idempotent. */
  dispose(): void;
}

// --- §5.1 Duplicated local constants (module-isolation rule, §2.1) --------------------
// Kept in sync BY HAND with `svg-renderer.ts`'s identically-named constants — this file
// must not import them.
export const LABEL_COLUMN_WIDTH = 160;
export const HEADER_HEIGHT = 32;
const LABEL_INDENT_PX = 16;
const LABEL_PADDING_PX = 8;
const MAX_ARIA_NAME_LENGTH = 200;
const DEFAULT_VIEW_MODE: ViewMode = 'week';
const DEFAULT_DENSITY: Density = 'default';
const DEFAULT_LOCALE = 'en';
const DEFAULT_ARIA_LABEL = 'Gantt chart';

/**
 * Default bounded viewport height (px) applied when `CanvasRendererOptions.viewportHeight` is
 * omitted (fix #37, spec-canvas-row-virtualization.md §4.2) — deliberately small and fixed,
 * independent of row count, since that independence is the entire point of this fix.
 */
const DEFAULT_VIEWPORT_HEIGHT_PX = 600;

/** Smallest viewport height honored — one header band plus one row at the most compact
 *  density, so a caller can never request a viewport too short to show a single row. */
const MIN_VIEWPORT_HEIGHT_PX = HEADER_HEIGHT + ROW_HEIGHT.compact;

/**
 * Number of rows painted/materialized on EITHER side of the currently scrolled-into-view row
 * range (fix #37, spec-canvas-row-virtualization.md §4.3/§5.1) — supersedes issue #36/PR #38's
 * `A11Y_WINDOW_OVERSCAN` (50, focus-centered). Now that Canvas mode has a real, bounded scroll
 * viewport, ONE shared `computeVisibleWindow()` result (scroll-position-driven, not focus-
 * position-driven) is used for BOTH the paint pass's windowed row repaint AND the hidden a11y
 * layer's windowed DOM rebuild — a smaller overscan than #36 used is sufficient here because
 * the window now tracks the REAL visible range (plus a keyboard/AT-navigation safety margin),
 * not a synthetic stand-in centered on focus alone.
 */
const CANVAS_VIRTUALIZATION_OVERSCAN_ROWS = 20;

/** Fixed, compile-time-constant font string — NEVER built from task/user data (§6). */
const TASK_LABEL_FONT = '12px system-ui, sans-serif';

/** ~half-size of the hand-drawn dependency arrowhead triangle (px), §5.4. */
const ARROWHEAD_SIZE_PX = 6;

/**
 * Resolves the effective bounded viewport height in CSS px (fix #37, spec §4.2) — always
 * `>= MIN_VIEWPORT_HEIGHT_PX`, regardless of what (if anything) the caller requested.
 */
export function resolveViewportHeightPx(options: CanvasRendererOptions): number {
  const requested = options.viewportHeight;
  if (requested !== undefined && Number.isFinite(requested) && requested > 0) {
    return Math.max(MIN_VIEWPORT_HEIGHT_PX, requested);
  }
  return DEFAULT_VIEWPORT_HEIGHT_PX;
}

/** A row index range — `endIndex < startIndex` (e.g. `{ startIndex: 0, endIndex: -1 }`) is the
 *  canonical "empty" representation, used when `rows.length === 0`. */
export interface RowWindow {
  readonly startIndex: number;
  readonly endIndex: number;
}

/** The raw scroll/viewport inputs `computeVisibleWindow()` needs — kept as one small value
 *  object (spec §3) rather than three loose positional args, so call sites read clearly and a
 *  future added input (e.g. horizontal windowing) has an obvious place to live. */
interface ScrollWindow {
  readonly scrollTop: number;
  /** Height, in CSS px, of the scrollable ROW band alone (i.e. the bounded viewport height
   *  MINUS the sticky header) — NOT the full `resolvedViewportHeightPx`. */
  readonly rowBandViewportPx: number;
}

/**
 * Maps a scroll position + viewport height into the row-index range that should be
 * painted/materialized this frame, padded by `overscanRows` on each side (fix #37, spec §4.3).
 * Pure, DOM-free — safe to unit-test directly and to property-test with fast-check.
 */
export function computeVisibleWindow(
  rows: readonly RowLayout[],
  scrollWindow: ScrollWindow,
  rowHeight: number,
  overscanRows: number,
): RowWindow {
  if (rows.length === 0) return { startIndex: 0, endIndex: -1 };
  const clampedScrollTop = Number.isFinite(scrollWindow.scrollTop) ? Math.max(0, scrollWindow.scrollTop) : 0;
  const rawStart = Math.floor(clampedScrollTop / rowHeight);
  const rawEnd = Math.ceil((clampedScrollTop + scrollWindow.rowBandViewportPx) / rowHeight);
  const lastIndex = rows.length - 1;
  const startIndex = Math.min(lastIndex, Math.max(0, rawStart - overscanRows));
  const endIndex = Math.min(lastIndex, Math.max(startIndex, rawEnd + overscanRows));
  return { startIndex, endIndex };
}

// --- Canvas backing-store dimension guard (spec-canvas-row-limit-fix.md, extended by
// spec-canvas-webkit-dimension-limit.md for WebKit/Safari) --------------------------------
//
// A `<canvas>` element's backing-store bitmap has a real, silent-failure ceiling in every
// browser this repo tests. Chromium's is a simple PER-AXIS cutoff:
// `canvas.height`/`canvas.width` = 65536 makes every subsequent `ctx.*` draw call silently
// no-op — no thrown exception, `getImageData` reads back fully transparent. `65535` paints
// correctly. This is empirically confirmed against the CURRENT, post-Chromium-fix ceiling
// (see spec-canvas-row-limit-fix.md §4.2 for why no additional safety margin is subtracted).
//
// WEBKIT/SAFARI (spec-canvas-webkit-dimension-limit.md §4) — measured 2026-08-20 against
// Playwright's bundled `webkit` project, build version "26.5" (`browser.version()`), via a
// binary-search methodology mirroring the Chromium fix's own. Findings:
//
// 1. FAILURE MODE (§4 Step 1): identical shape to Chromium — silent no-op. No exception is
//    ever thrown at `canvas.width =`/`canvas.height =` assignment, at `getContext('2d')`, or
//    at any draw call (`fillRect`), for shapes far beyond every plausible ceiling (confirmed
//    up to 100,000 x 100,000). `getImageData` simply reads back fully transparent
//    (`[0,0,0,0]`) past the ceiling. This confirms the proactive-guard shape (this file's
//    existing approach) is still correct for WebKit too — no `try/catch`-around-paint
//    redesign needed.
// 2. INDEPENDENT PER-AXIS CAP (§4 Step 2): a genuine, reproducible per-axis ceiling DOES
//    exist, independent of area — measured at exactly 4,194,305px on either axis alone
//    (`width=1, height=4,194,305` paints; `height=4,194,306` does not; confirmed symmetric
//    for `height=1` varying width; reproduced identically across 3 independent fresh-browser
//    trials). However, this WebKit-real per-axis ceiling (~4.19M) is dramatically LARGER than
//    Chromium's existing `MAX_CANVAS_DIMENSION_PX` (65,535), which already runs UNCONDITIONALLY
//    for every engine, including WebKit, strictly before the WebKit-only branch below. Any
//    shape that reaches the WebKit branch has therefore already had both axes confirmed
//    `<= 65,535` — WebKit's own, much larger per-axis ceiling can never be the binding
//    constraint. Per this measurement, no separate `MAX_CANVAS_DIMENSION_PX_WEBKIT` constant
//    or check is added — it would be permanently unreachable dead code. (If a future
//    WebKit build is ever found with a per-axis ceiling BELOW 65,535, that would need its own
//    re-measurement and a new constant — not expected given this finding, but noting the
//    reasoning so a future re-check knows what to look for.)
// 3. AREA CEILING (§4 Step 3) — NOT a single stable number. Binary-searching a near-square
//    shape in a freshly-launched, single-canvas browser page found the boundary at exactly
//    `16384 x 16384` (`16383 x 16383` paints; `16384 x 16384` — 268,435,456px², exactly 2^28 —
//    does not) in that isolated condition, consistent with an underlying ~1 GiB
//    (2^30 byte, `width * height * 4`) total backing-store budget. BUT this ceiling was found
//    to be highly sensitive to the page's accumulated allocation history: the exact same
//    `16384 x 16384` shape PAINTED SUCCESSFULLY when it was the very first canvas ever
//    created in a fresh page, yet FAILED after ~14 prior large-canvas probes earlier in the
//    same page session (each explicitly shrunk back to `1x1` after use, which did not fully
//    prevent the effect) — i.e., the real ceiling moved down under realistic cumulative
//    memory pressure, not just varying by aspect ratio. This directly matches the
//    RAM-relative-limit concern flagged in the spec (§3 point 3 / §4 Step 4) rather than a
//    fixed platform fact the way Chromium's 65,535 was judged to be.
// 4. CHOSEN CONSTANT — a DEFENSIBLY CONSERVATIVE FLOOR, not the best-case empirical number,
//    per the spec's explicit instruction (§4 Step 4, §5 Option A's own "still inherently a
//    conservative guess" framing): `MAX_CANVAS_AREA_PX_WEBKIT = 16_777_216` (4096 x 4096,
//    2^24px²). This is ~16x under the best-case ~2^28px² ceiling measured above, is itself
//    the most-conservative figure independently cited across public sources for older iOS
//    Safari (spec §3 point 2), and was confirmed (2026-08-20, same Playwright webkit build)
//    to paint correctly even as the very first canvas allocation in a fresh browser page —
//    i.e. it is never the binding constraint in any condition this methodology observed,
//    leaving real headroom for (a) actual Safari/iOS builds this Linux/WPE-based Playwright
//    `webkit` project does not claim to reproduce exactly (spec §4 Step 4/§12.2's caveat),
//    (b) real host pages that have already allocated meaningful memory before Canvas mode
//    mounts (the realistic embedding scenario, unlike this measurement's isolated lab
//    conditions), and (c) lower-RAM real devices than this measurement's CI/dev machine.

/**
 * Hard per-axis ceiling for a `<canvas>` element's backing-store bitmap — applies to EVERY
 * engine (Chromium and default/fallback branch alike). See the comment block above for how
 * this number was derived and WebKit's own (much larger, and therefore non-binding) per-axis
 * finding.
 */
export const MAX_CANVAS_DIMENSION_PX = 65_535;

/**
 * WebKit-only backing-store AREA ceiling (physical `width * height`, in px²) — see the
 * comment block above `MAX_CANVAS_DIMENSION_PX` for the full empirical methodology, the
 * measured-but-unstable real ceiling this deliberately sits far under, and why it is framed
 * as a conservative floor rather than an exact number. Only checked on the `isWebKitEngine()`
 * branch — never applied to Chromium or any other engine (§5 Option A, engine detection).
 */
export const MAX_CANVAS_AREA_PX_WEBKIT = 16_777_216;

/**
 * Task-count cap shared by Canvas-mode `exportSvg()` and `exportPng()` (security.md: limit
 * size). The SVG renderer is not virtualized (~8 DOM nodes per row), so a Canvas-mode
 * `exportSvg()` builds the whole chart and a multi-MB string in ONE synchronous task.
 *
 * Measured 2026-10-15 in headless Chromium 153 (Apple silicon, offscreen createSvgRenderer +
 * exportSvg, 1 ms/row dominated by the build, not serialization), main-thread block per call:
 *   rows    native Temporal    @js-temporal/polyfill     string
 *   2,100   0.9 s              2.7 s                     1.6 MB
 *   5,000   2.1 s              6.1 s                     3.9 MB
 *   10,000  4.1 s              11.3 s                    7.8 MB   <- the originally proposed cap
 * `inlineComputedStyle:false` saves only ~0.1-0.4 s. 10,000 was unreasonably slow with the
 * polyfill most consumers still use, while ~2,700 (3 s) would leave almost no headroom above the
 * 2,000-task Canvas threshold, so the cap is 5,000 VISIBLE rows (collapsed descendants are not
 * counted): a bounded multi-second block (native ~2 s, polyfill ~6 s), not a hang. Accepted for an
 * explicit, user-triggered export.
 * Raising it is a deliberate "limit size" decision; there is no per-call override in v1.
 */
export const MAX_CANVAS_EXPORT_ROWS = 5_000;

/**
 * Inferred, not queried — no capability-query API exists for a `<canvas>` backing-store
 * limit. Internal only, not exported (small public surface, coding-conventions.md).
 * Standard "Safari but not actually Chrome/Chromium/Android" UA pattern — Chrome/Edge/etc.
 * all include the literal substring "Safari" in their UA string for legacy-compat reasons, so
 * a plain substring check is insufficient; this must positively EXCLUDE every known
 * Chromium-family marker too. `navigator.userAgent` is client-controlled/spoofable — see
 * spec-canvas-webkit-dimension-limit.md §10 for why this is treated as a correctness
 * (not security) concern: the worst case of a misdetection is the same "blank chart, no
 * error" failure this guard exists to close, never a data-integrity/injection risk.
 */
export function isWebKitEngine(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /^((?!chrome|chromium|crios|edg|android).)*safari/i.test(ua);
}

/**
 * Thrown by `createCanvasRenderer()`/`CanvasRendererHandle.update()`/`.setOptions()` when the
 * computed physical (post-devicePixelRatio) canvas bitmap size would exceed the applicable
 * `<canvas>` backing-store limit — this is the ONLY way this file fails on an oversized
 * project; it never silently renders a blank bitmap. See the module-level comment above
 * `MAX_CANVAS_DIMENSION_PX` for the full empirical rationale (Chromium's per-axis ceiling,
 * applied to every engine; WebKit's additional, engine-gated area ceiling) — not repeated
 * here so there is exactly ONE place to update if that rationale ever changes.
 */
export class CanvasDimensionExceededError extends Error {
  /** 'area' is reported when neither individual axis exceeds `MAX_CANVAS_DIMENSION_PX`, but
   *  `width * height` exceeds `MAX_CANVAS_AREA_PX_WEBKIT` on the WebKit-only branch. Existing
   *  'width'/'height' members and their meaning are UNCHANGED from the shipped Chromium fix. */
  readonly axis: 'width' | 'height' | 'area';

  /** For axis 'width'|'height': the offending physical pixel LENGTH on that axis (unchanged
   *  meaning/unit from the shipped Chromium fix). For axis 'area': the offending physical
   *  pixel AREA (`physicalWidth * physicalHeight`). Always the exact quantity compared
   *  against `limitPx` to decide to throw — kept as one field (not made optional) so existing
   *  'width'/'height' consumers see no type-level change. */
  readonly physicalPx: number;
  /** The ceiling `physicalPx` was compared against — `MAX_CANVAS_DIMENSION_PX` for
   *  'width'/'height', `MAX_CANVAS_AREA_PX_WEBKIT` for 'area'. */
  readonly limitPx: number;
  readonly rowCount: number;
  readonly devicePixelRatio: number;

  /** Populated ONLY when `axis === 'area'`; `undefined` for 'width'/'height' (unchanged shape
   *  there). The two physical dimensions whose product produced `physicalPx`, given for free
   *  since render() already computed both — lets a catch site log/report the actual shape
   *  that overflowed, not just the product. */
  readonly physicalWidth?: number | undefined;
  readonly physicalHeight?: number | undefined;

  constructor(
    axis: 'width' | 'height' | 'area',
    physicalPx: number,
    limitPx: number,
    rowCount: number,
    devicePixelRatio: number,
    areaDimensions?: { readonly physicalWidth: number; readonly physicalHeight: number },
  ) {
    const message =
      axis === 'area'
        ? `canvas-renderer: computed canvas area (${physicalPx}px², ${areaDimensions?.physicalWidth}x` +
          `${areaDimensions?.physicalHeight} physical) exceeds this engine's safe <canvas> ` +
          `backing-store area limit (${limitPx}px²). This chart has ${rowCount} row(s) at ` +
          `devicePixelRatio=${devicePixelRatio}. Reduce the task/row count, use a more compact ` +
          `density, narrow the visible time range, or catch this error and fall back to ` +
          `createSvgRenderer(), which has no such limit.`
        : `canvas-renderer: computed canvas ${axis} (${physicalPx}px physical) exceeds the browser's ` +
          `safe <canvas> backing-store limit (${limitPx}px). This chart has ${rowCount} row(s) at ` +
          `devicePixelRatio=${devicePixelRatio}. Reduce the task/row count, use a more compact ` +
          `density, narrow the visible time range, or catch this error and fall back to ` +
          `createSvgRenderer(), which has no such limit.`;
    super(message);
    this.name = 'CanvasDimensionExceededError';
    this.axis = axis;
    this.physicalPx = physicalPx;
    this.limitPx = limitPx;
    this.rowCount = rowCount;
    this.devicePixelRatio = devicePixelRatio;
    this.physicalWidth = areaDimensions?.physicalWidth;
    this.physicalHeight = areaDimensions?.physicalHeight;
  }
}

// --- §5.2 Design tokens ------------------------------------------------------------------

export interface DesignTokens {
  readonly gridToday: string;
  readonly gridHoliday: string;
  readonly gridWeekend: string;
  readonly gridLine: string;
  readonly bgSubtle: string;
  readonly fgMuted: string;
  readonly borderStrong: string;
  readonly border: string;
  readonly fg: string;
  readonly taskMilestone: string;
  readonly taskDefault: string;
  readonly taskCompleted: string;
  readonly taskCritical: string;
  readonly taskCriticalDash: readonly number[];
  readonly taskCriticalStrokeWidth: number;
  readonly taskSelected: string;
  readonly taskSelectedWidth: number;
  readonly taskSelectedOffset: number;
  readonly taskFocus: string;
  readonly taskFocusWidth: number;
  readonly depLine: string;
}

/**
 * Resolves `--fg-*` CSS custom properties into concrete color/number values, once per
 * `render()` call. Unlike SVG (which paints `var(--fg-*, fallback)` directly and lets the
 * browser resolve it at paint time), `CanvasRenderingContext2D.fillStyle`/`strokeStyle` do
 * NOT understand `var(...)` — they need an already-resolved string, so this function exists
 * to avoid a real theming regression versus SVG (spec §5.2). Every value here is host-app
 * CSS, not `task`-scoped untrusted data — a different trust boundary than `task.color`
 * (§6), which always flows through `validateTaskColor` on its own path, never through here.
 */
export function resolveDesignTokens(container: HTMLElement): DesignTokens {
  const style = getComputedStyle(container);
  const color = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
  const dash = (name: string, fallback: readonly number[]): readonly number[] => {
    const raw = style.getPropertyValue(name).trim();
    if (!raw) return fallback;
    const parsed = raw.split(/\s+/).map(Number);
    return parsed.every((n) => Number.isFinite(n) && n >= 0) ? parsed : fallback;
  };
  const num = (name: string, fallback: number): number => {
    const raw = Number(style.getPropertyValue(name));
    return Number.isFinite(raw) && raw !== 0 ? raw : fallback;
  };
  return {
    gridToday: color('--fg-grid-today', '#fef3c7'),
    gridHoliday: color('--fg-grid-holiday', '#fee2e2'),
    gridWeekend: color('--fg-grid-weekend', '#f9fafb'),
    gridLine: color('--fg-grid-line', '#e5e7eb'),
    bgSubtle: color('--fg-bg-subtle', '#f3f4f6'),
    fgMuted: color('--fg-fg-muted', '#6b6b73'),
    borderStrong: color('--fg-border-strong', '#d4d4d8'),
    border: color('--fg-border', '#e5e7eb'),
    fg: color('--fg-fg', '#18181b'),
    taskMilestone: color('--fg-task-milestone', '#f59e0b'),
    taskDefault: color('--fg-task-default', '#6366f1'),
    taskCompleted: color('--fg-task-completed', '#10b981'),
    taskCritical: color('--fg-task-critical', '#ef4444'),
    taskCriticalDash: dash('--fg-task-critical-dash', [4, 2]),
    taskCriticalStrokeWidth: num('--fg-task-critical-stroke-width', 2),
    taskSelected: color('--fg-task-selected', '#4338ca'),
    taskSelectedWidth: num('--fg-task-selected-width', 2),
    taskSelectedOffset: num('--fg-task-selected-offset', 2),
    taskFocus: color('--fg-task-focus', '#0369a1'),
    taskFocusWidth: num('--fg-task-focus-width', 2),
    depLine: color('--fg-dep-line', '#64748b'),
  };
}

/** Feature-detected once at module load (spec §10.2): `ctx.roundRect` is broadly supported
 *  in modern evergreen browsers but not universal on older engines — fall back to a plain
 *  rect (square corners) when absent, a graceful visual degradation, not a functional
 *  failure. */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.beginPath();
    ctx.rect(x, y, width, height);
  }
}

/** Minimal CSS.escape-equivalent for a `data-task-id` value interpolated into an attribute
 *  selector string (`querySelector`). `task.id` is a branded, developer-controlled `TaskId`
 *  (never raw untrusted host free-text), but this is cheap defense-in-depth against a value
 *  containing a `"` breaking the selector string. Kept in sync BY HAND with
 *  `svg-renderer.ts`'s identically-behaved copy (spec §2.1 — small/isolated enough that
 *  duplication, not extraction, is the deliberate choice here). */
function cssEscapeAttr(value: string): string {
  const css = (globalThis as { CSS?: { escape?: (v: string) => string } }).CSS;
  if (css?.escape) return css.escape(value);
  return value.replace(/["\\]/g, '\\$&');
}

/** What a repaint derives from the data and options alone (not from the scroll position). */
interface CanvasLayout {
  /** The calendar date it was made on: the today column and line follow the clock. */
  readonly day: string;
  readonly timeScale: TimeScale;
  readonly rows: readonly RowLayout[];
  // Filled after the guards that can still reject the frame.
  gridColumns?: GridColumn[];
  bars?: Map<TaskId, TaskBarLayout>;
}

/**
 * Creates and mounts a Canvas renderer into `container` — appends one
 * `<canvas class="fg-timeline-canvas">` child plus one hidden `<div class="fg-timeline-a11y-
 * layer">` child (Ticket 2). Same call shape as `createSvgRenderer` (container-first, input,
 * optional options) — deliberate, so a future auto-switch call site is a one-line change, not
 * a signature adaptation.
 */
/**
 * Every piece of closure state `render()` reads from or assigns to, grouped into ONE object
 * so `update()`/`setOptions()` can snapshot-and-restore it atomically on a failed `render()`
 * (spec-canvas-row-limit-fix.md §5.3, hardened per its own follow-up review — a previous,
 * hand-rolled per-field rollback missed `timeScale`, since `render()` can still throw AFTER
 * assigning it, from `renderer-base.ts`'s independent `MAX_GRID_COLUMNS` guard inside
 * `computeGridColumns`, not just from the dimension guard above). Grouping every mutated
 * field into one object makes the rollback exhaustive BY CONSTRUCTION — a future field
 * `render()` starts assigning is automatically covered by the same snapshot/restore, no
 * per-field bookkeeping to remember.
 */
interface RenderState {
  readonly input: CanvasRendererInput;
  readonly options: CanvasRendererOptions;
  // Mutable (not readonly) — the only field `render()` itself assigns, once, after every
  // guard that can still throw has passed.
  timeScale: TimeScale;
}

export function createCanvasRenderer(
  container: HTMLElement,
  input: CanvasRendererInput,
  options: CanvasRendererOptions = {},
  svgFactory?: CanvasSvgFactory,
): CanvasRendererHandle {
  // `timeScale` is assigned inside render(), which always runs synchronously below before
  // the handle is returned — never read while still the placeholder (definite-assignment
  // asserted, same spirit as the previous `let currentTimeScale!: TimeScale`).
  let state: RenderState = {
    input,
    options: { ...options },
    timeScale: undefined as unknown as TimeScale,
  };
  // Same contract as `state.timeScale`: the label-column width the last SUCCESSFUL render
  // actually painted with, assigned only past every throwing guard (see `render()` below), so
  // `getLabelColumnWidth()` never reports a width that was never painted.
  let currentLabelColumnWidth = LABEL_COLUMN_WIDTH;
  let destroyed = false;
  const releaseDateLabels = retainDateLabels();
  let drag: CanvasDrag | undefined;
  // One entry per `RenderState` object (replaced by `update()`/`setOptions()`, kept by scroll
  // renders): O(rows) layout runs once per state, not once per hover/press. A failed render rolls
  // `state` back to a previous object whose entry is still valid.
  const layoutMemo = new WeakMap<RenderState, Pick<DragView, 'rows' | 'rowHeight' | 'selected' | 'critical'>>();
  const dragView = (): DragView => {
    let m = layoutMemo.get(state);
    if (!m) {
      const density = state.options.density ?? DEFAULT_DENSITY;
      m = {
        rows: layoutRows(state.input.tasks, density, state.input.collapsedIds),
        rowHeight: ROW_HEIGHT[density],
        selected: new Set(state.input.selectedTaskIds ?? []),
        critical: new Set(state.input.criticalPath?.criticalTaskIds ?? []),
      };
      layoutMemo.set(state, m);
    }
    return {
      ...m,
      key: state,
      timeScale: state.timeScale,
      offsetX: currentLabelColumnWidth,
      rollup: state.input.rollup,
      rtl: state.options.rtl === true,
    };
  };
  let dragTokens: DesignTokens | undefined;
  // Tracks the resolved `focusedTaskId` (`state.input.focusedTaskId ?? rows[0]?.task.id`) as of
  // the END of the PREVIOUS `renderPixels()` call (fix #37 follow-up, spec §5.2). `render()` runs
  // on every vertical scroll or resize (not horizontal scroll), not just on a `focusedTaskId`-changing `update()` — unconditionally
  // re-running `ensureFocusedRowVisible()` on EVERY render would immediately undo a plain user
  // scroll (mouse wheel, scrollbar drag, or a programmatic `container.scrollTop` write) back to
  // whichever row is currently considered "focused", which defaults to row 0 whenever no task has
  // ever been focused yet — the common just-mounted state. Comparing against the LAST resolved
  // value (not against `state.input.focusedTaskId` alone) means the auto-scroll-to-reveal only
  // fires when focus actually CHANGED between renders, letting a plain scroll/resize repaint leave
  // `container.scrollTop` exactly as the user/host left it. A `Symbol` sentinel (not `undefined`)
  // distinguishes "never rendered yet" from "rendered once with a resolved focus of `undefined`"
  // (only reachable when `rows` is empty) — both must still trigger the very first auto-scroll.
  // The O(tasks) and O(days) derivations of the current data and options. Scroll, resize and focus
  // repaints reuse it; `update()` (a new data revision) and `setOptions()` drop it.
  let layout: CanvasLayout | undefined;
  const NEVER_RENDERED = Symbol('canvas-renderer:never-rendered');
  let lastFocusedTaskId: TaskId | undefined | typeof NEVER_RENDERED = NEVER_RENDERED;

  // `container` is now the REAL scroll viewport (fix #37, spec §4.1) — canvas becomes
  // `position: sticky` so it stays pinned at `container`'s visible top edge as `container`
  // itself scrolls. This unconditionally sets `container`'s own height/overflow, a deliberate,
  // documented Canvas-mode-only mount() contract change (see this file's header comment and
  // that spec's §4.1 for the full rationale) — SVG mode has no equivalent and is unaffected. The host's
  // own inline values are put back by `destroy()` (and by a failed construction).
  const { height: hostHeight, overflowY: hostOverflowY } = container.style;
  const restoreContainer = (): void => {
    Object.assign(container.style, { height: hostHeight, overflowY: hostOverflowY });
  };
  container.style.overflowY = 'auto';

  const canvas = document.createElement('canvas');
  canvas.className = 'fg-timeline-canvas';
  canvas.style.position = 'sticky';
  canvas.style.top = '0';
  canvas.style.left = '0';
  // `block`, not the inline default: an inline canvas leaves a descender gap under it, which would
  // leave the label canvas below (a few px low at scrollTop 0) once it is pulled up over this one.
  canvas.style.display = 'block';
  container.appendChild(canvas);

  // The pinned label column: a narrow opaque sticky sibling holding the row labels, toggles, the label
  // divider and the top-left corner. Compositor-pinned on horizontal scroll (a column painted into the
  // scrolling bitmap would slide for a frame and snap back). `pointer-events: none` keeps every listener on
  // `canvas` as before. Inserted right after `canvas` BEFORE any drag overlay exists, so the overlay later
  // lands between the two and the ghost/handles pass under the column.
  const labels = document.createElement('canvas');
  labels.className = 'fg-timeline-canvas-labels';
  labels.setAttribute('aria-hidden', 'true');
  Object.assign(labels.style, {
    position: 'sticky',
    top: '0',
    // Logical, not 'left': a RTL scroll container puts the inline start at the right.
    insetInlineStart: '0',
    display: 'block',
    pointerEvents: 'none',
    background: 'var(--fg-bg,#fff)',
  });
  container.appendChild(labels);
  const lctx = labels.getContext('2d');

  const maybeCtx = canvas.getContext('2d');
  if (maybeCtx === null || lctx === null) {
    // §6 point 4: reject rather than silently no-op — a confusing "nothing rendered, no
    // error" state is itself a defensive-programming/DoS-adjacent failure mode.
    canvas.remove();
    labels.remove();
    restoreContainer();
    throw new Error('canvas-renderer: 2D context unavailable');
  }
  // Re-bound with a non-nullable declared type (not a narrowing) — TypeScript does not
  // preserve control-flow narrowing of an outer `const` across the nested `render()`
  // closure below, so this must be its own definitely-typed binding, not a relied-upon
  // narrow of `maybeCtx`.
  const ctx: CanvasRenderingContext2D = maybeCtx;
  const labelCtx: CanvasRenderingContext2D = lctx;

  // Gives `container` a real `scrollHeight` beyond the bounded canvas (fix #37, spec §4.1) —
  // a plain, non-positioned, zero-content block whose `style.height` is set to the FULL
  // (unbounded) content height on every render(). `container.scrollTop` therefore ranges over
  // the full logical content height even though the canvas backing store itself never does.
  const spacerEl = document.createElement('div');
  spacerEl.className = 'fg-timeline-canvas-spacer';
  spacerEl.setAttribute('aria-hidden', 'true');
  container.appendChild(spacerEl);

  // --- Hidden ARIA grid layer construction (Ticket 2, spec §5.1; repositioned for #37) ----
  // Visually hidden, but focusable/AT-reachable — the standard "sr-only" technique, NOT
  // display:none/visibility:hidden (both remove an element from the accessibility tree AND
  // the tab order). Set via inline styles — `@fluxgantt/core` ships no base stylesheet.
  const a11yLayer = document.createElement('div');
  a11yLayer.className = 'fg-timeline-a11y-layer';
  // `position: sticky` (not `absolute`, as Ticket 2 originally shipped it) — now that
  // `container` is the real scroll viewport (fix #37), an `absolute`-positioned layer would
  // scroll away with the rest of `container`'s content as `scrollTop` increases (absolute
  // positioning resolves against the containing block's UN-scrolled coordinate space), which
  // could fight `ensureFocusedRowVisible()`'s own intentional `container.scrollTop` writes via
  // the browser's native focus-scroll-into-view behavior. `sticky` keeps this layer pinned at
  // `container`'s visible top-left corner at all times, mirroring `canvas`'s own sticky
  // positioning above — empirically re-verified via this ticket's new Playwright a11y test
  // (ArrowDown past the bottom of the initial window scrolls `container` correctly, with no
  // fighting/jump), see `tests/a11y/canvas-renderer.spec.ts`.
  a11yLayer.style.position = 'sticky';
  a11yLayer.style.top = '0';
  // Logical, not 'left': a RTL scroll container puts the content's start at the RIGHT, and a physical
  // `left: 0` sticky inset parks this layer at the far end, so Tab into a scrolled chart would scroll
  // the container back to reveal it (identical to `left` in LTR).
  a11yLayer.style.insetInlineStart = '0';
  a11yLayer.style.width = '1px';
  a11yLayer.style.height = '1px';
  a11yLayer.style.margin = '-1px';
  a11yLayer.style.border = '0';
  a11yLayer.style.padding = '0';
  a11yLayer.style.overflow = 'hidden';
  a11yLayer.style.clip = 'rect(0px, 0px, 0px, 0px)';
  a11yLayer.style.clipPath = 'inset(50%)';
  a11yLayer.style.whiteSpace = 'nowrap';
  // `insertBefore(a11yLayer, canvas)`, NOT `appendChild` (bug found + fixed in this change) —
  // `position: sticky` only pins an element once its OWN natural (pre-scroll, static-flow)
  // position has been reached by scrolling. `canvas` is inserted first specifically so its
  // natural top-of-flow offset is ~0 and its `sticky top: 0` applies immediately, with no
  // scrolling required (comment above `canvas.style.position = 'sticky'`). A plain
  // `container.appendChild(a11yLayer)` here would place it AFTER `spacerEl` (which reserves the
  // full, unbounded content height — tens of thousands of pixels at real task counts), so
  // `a11yLayer`'s own natural static-flow offset would be ~`spacerEl`'s full height, not 0 —
  // `sticky` would then only kick in after scrolling nearly to the BOTTOM of the content.
  // Concretely, this made every focusable row's real `getBoundingClientRect()` sit off-screen,
  // tens of thousands of pixels down, at `container.scrollTop = 0`: the browser's native
  // focus-scroll-into-view behavior (triggered by a bare Tab press, or any `.focus()` call
  // without `{ preventScroll: true }`) would then yank `container.scrollTop` almost to the
  // bottom just to bring the tabindex="0" row into view — which in turn changed which rows
  // `computeVisibleWindow()` materializes into `a11yLayer` on the very next render (triggered
  // by the resulting `focusin` event), so the row the browser had just focused was gone from
  // the DOM by the time that render finished, dropping focus back to `<body>` entirely. Placing
  // `a11yLayer` first (natural offset ~0, sticky pinned from the very first paint) fixes all of
  // it at the root cause. Caught empirically by `tests/a11y/canvas-renderer.spec.ts` (native Tab
  // order, ArrowDown-from-native-Tab-focus, and the ArrowDown-past-viewport regression test).
  container.insertBefore(a11yLayer, canvas);

  // Reentrancy guard (spec §5.1/§8.3) — prevents the a11y-layer rebuild's own `.focus()` call
  // (below, in render()) or DOM removal from recursively re-entering render() via focusin/
  // focusout, which the rebuild itself synchronously fires.
  let paintedFocus = ''; // the focus the last paint showed (`handleFocusChange`)
  let isRendering = false;
  a11yLayer.addEventListener('focusin', handleFocusChange);
  a11yLayer.addEventListener('focusout', handleFocusChange);
  // Focus a click put on a row keeps the frame and ring hidden until a key is pressed, as
  // `:focus-visible` does for the SVG rows.
  let pointerFocus = false;
  const onCanvasPointerUp = (): void => {
    pointerFocus = true;
  };
  const onKeyDown = (): void => {
    if (!pointerFocus) return;
    pointerFocus = false;
    if (a11yLayer.contains(document.activeElement)) render();
  };
  canvas.addEventListener('pointerup', onCanvasPointerUp);
  document.addEventListener('keydown', onKeyDown, true);

  // --- Scroll + resize wiring (fix #37, spec §4.5/§4.6) -----------------------------------
  // A single shared rAF-coalescing scheduler: any number of scroll/resize events arriving
  // within one animation frame collapse into exactly one `render()` call, never a pile-up.
  //
  // Horizontal-only scrolling needs no repaint: nothing in `renderPixels()` reads `scrollLeft` (the
  // bitmap is full width, the label column is a compositor-pinned sibling). So the frame callback
  // repaints only when something else asked for a render (`needFull`) or `scrollTop` moved since the
  // last paint; otherwise it just refreshes the drag overlay and the WebKit-RTL pin shift.
  let pendingRenderRaf: number | undefined;
  let needFull = false;
  let paintedScrollTop = Number.NaN;
  const pinLabels = makePin(labels, container);
  const syncPin = (): void => pinLabels(state.options.rtl !== true);
  function scheduleFrame(): void {
    if (pendingRenderRaf !== undefined || destroyed) return;
    pendingRenderRaf = requestAnimationFrame(() => {
      pendingRenderRaf = undefined;
      if (destroyed) return;
      if (needFull || container.scrollTop !== paintedScrollTop) {
        needFull = false;
        render();
      } else {
        drag?.onRender();
        syncPin();
      }
    });
  }
  function scheduleRender(): void {
    needFull = true;
    scheduleFrame();
  }
  container.addEventListener('scroll', scheduleFrame, { passive: true });

  // Feature-detected (spec §4.5) — `ResizeObserver` is broadly supported in modern evergreen
  // browsers but not universal on every embedding target; absence degrades gracefully to
  // "repaint only on explicit update()/setOptions() calls", not a functional failure (same
  // feature-detect posture as `ctx.roundRect` above).
  const resizeObserver: ResizeObserver | undefined =
    typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleRender) : undefined;
  resizeObserver?.observe(container);

  try {
    render();
  } catch (err) {
    // Mirrors the null-2D-context guard above (§5.3 of the fix spec) — leave no half-mounted
    // canvas, spacer, or a11y layer behind on a construction-time failure.
    resizeObserver?.disconnect();
    container.removeEventListener('scroll', scheduleFrame);
    canvas.remove();
    labels.remove();
    spacerEl.remove();
    a11yLayer.remove();
    restoreContainer();
    throw err;
  }

  return {
    canvas,
    container,
    interactionRoot: a11yLayer,
    pointerEventTarget: canvas,
    update(nextInput: CanvasRendererInput, nextOptions?: Partial<CanvasRendererOptions>): void {
      if (destroyed) return;
      const previousState = state;
      // Same data token and every passed option equal (any doubt means a new layout).
      let same = nextInput.rev !== undefined && nextInput.rev === state.input.rev;
      for (const k in nextOptions)
        same &&= nextOptions[k as keyof CanvasRendererOptions] === state.options[k as keyof CanvasRendererOptions];
      if (!same) layout = undefined;
      state = { ...state, input: nextInput, options: { ...state.options, ...nextOptions } };
      try {
        render();
      } catch (err) {
        layout = undefined; // it may describe the rejected input
        // Roll back the WHOLE state object at once (input, options, AND timeScale) —
        // atomic-by-construction, so every piece of state this handle exposes reflects the
        // last SUCCESSFUL render, never a half-applied new one, no matter which guard inside
        // render() is what actually threw (spec §5.3).
        state = previousState;
        throw err;
      }
    },
    setOptions(nextOptions: Partial<CanvasRendererOptions>): void {
      if (destroyed) return;
      const previousState = state;
      layout = undefined;
      state = { ...state, options: { ...state.options, ...nextOptions } };
      try {
        render();
      } catch (err) {
        layout = undefined; // it may describe the rejected options
        state = previousState;
        throw err;
      }
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      releaseDateLabels();
      a11yLayer.removeEventListener('focusin', handleFocusChange);
      a11yLayer.removeEventListener('focusout', handleFocusChange);
      document.removeEventListener('keydown', onKeyDown, true);
      container.removeEventListener('scroll', scheduleFrame);
      resizeObserver?.disconnect();
      if (pendingRenderRaf !== undefined) {
        cancelAnimationFrame(pendingRenderRaf);
        pendingRenderRaf = undefined;
      }
      drag?.dispose();
      drag = undefined;
      canvas.remove();
      labels.remove();
      spacerEl.remove();
      a11yLayer.remove();
      restoreContainer();
    },
    swap(error, remount): void {
      if (!(error instanceof CanvasDimensionExceededError)) return;
      queueMicrotask(() => {
        if (destroyed) return;
        const hadFocus = container.contains(document.activeElement);
        remount(container);
        if (hadFocus) container.querySelector<SVGElement>('[tabindex="0"]')?.focus({ preventScroll: true });
      });
    },
    getTimeScale(): TimeScale {
      // No `destroyed` guard needed — returns the last render's TimeScale (harmless, pure
      // data) even after destroy(), same non-throwing spirit as the rest of this handle.
      return state.timeScale;
    },
    getLabelColumnWidth(): number {
      return currentLabelColumnWidth;
    },
    hitTestRow,
    hitTestBar: (clientX, clientY, pointerType) => drag?.hitTestBar(clientX, clientY, pointerType),
    attachDrag(controller: PointerDragController, callbacks: CanvasDragCallbacks): () => void {
      drag?.dispose();
      const host: CanvasDragHost = {
        canvas,
        container,
        headerHeight: HEADER_HEIGHT,
        view: dragView,
        pinned: (clientX) => pinnedDistance(labels, state.options.rtl === true, currentLabelColumnWidth, clientX),
        selectedCount: () => state.input.selectedTaskIds?.length ?? 0,
        viewportHeight: () => resolveViewportHeightPx(state.options),
        tokens: () => (dragTokens ??= resolveDesignTokens(container)),
        paintBar: (c, task, bar, ox, oy, critical, selected, rolled) =>
          paintTaskBar(c, task, bar, ox, oy, critical, selected, host.tokens() as DesignTokens, rolled),
      };
      const mine = createCanvasDrag(host, controller, callbacks);
      drag = mine;
      return () => {
        mine.dispose();
        if (drag === mine) drag = undefined;
      };
    },
    getRowAnchor(rowIndex: number): { clientX: number; clientY: number } {
      const rect = canvas.getBoundingClientRect();
      const lr = labels.getBoundingClientRect();
      const rowHeight = ROW_HEIGHT[state.options.density ?? DEFAULT_DENSITY];
      const y = HEADER_HEIGHT + rowIndex * rowHeight - container.scrollTop + rowHeight / 2;
      // The centre of the PINNED label canvas, where it really is (the chart canvas may be scrolled away).
      return {
        clientX: (lr.left + lr.right) / 2,
        clientY: rect.top + Math.min(Math.max(y, HEADER_HEIGHT), rect.height),
      };
    },
    getRenderState: () => state,
    createExportSvg(): CanvasExportSvgSource {
      if (!svgFactory || destroyed) {
        throw new Error('canvas-renderer: createExportSvg is unavailable (no svgFactory or destroyed)');
      }
      // Count the rows that will actually be built (collapsed descendants are dropped by
      // `layoutRows`), so collapsing a subtree genuinely gets a big plan under the cap.
      const n = layoutRows(state.input.tasks, state.options.density ?? 'default', state.input.collapsedIds).length;
      if (n > MAX_CANVAS_EXPORT_ROWS) {
        throw new Error(
          `gantt.exportSvg: ${n} visible rows exceeds the Canvas-mode export limit (${MAX_CANVAS_EXPORT_ROWS}) — collapse some rows first`,
        );
      }
      // Hidden but style-resolving: lives inside `container` so inherited `--fg-*` custom
      // properties resolve as for the live chart. A 0x0 `overflow:hidden` box contributes
      // nothing to `container`'s scrollable overflow, so scroll position and the spacer are
      // never perturbed; `visibility:hidden` keeps the rows out of focus order and AT.
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden';
      container.appendChild(host);
      let r: SvgRendererHandle;
      try {
        r = svgFactory(host, state.input, { ...state.options, showLinkHandles: false });
      } catch (e) {
        host.remove();
        throw e;
      }
      return {
        svg: r.svg,
        dispose() {
          r.destroy();
          host.remove();
        },
      };
    },
  };

  function handleFocusChange(e: Event): void {
    // Ignore focus events caused by our OWN DOM rebuild inside render() (spec §5.2/§8.3), and
    // any stray event arriving after destroy().
    if (isRendering || destroyed) return;
    // Focus moving to another row of this layer: the focusin that follows does the one rebuild. Rebuilding
    // on this focusout would detach the row that is about to receive focus.
    if (e.type === 'focusout' && a11yLayer.contains((e as FocusEvent).relatedTarget as Node | null)) return;
    // Focus handed to an element that marks itself `data-fg-focus-keep` (a cell editor in a host next to the canvases)
    // is a temporary leave: the editor returns it to the same cell, so painting twice would show nothing new.
    if (e.type === 'focusout' && ((e as FocusEvent).relatedTarget as Element | null)?.closest?.('[data-fg-focus-keep]')) return;
    // A focusin on the row / cell that the last paint already shows as focused changes nothing on screen.
    if (e.type === 'focusin') {
      const t = e.target as Element;
      const id = t.closest?.('[data-task-id]')?.getAttribute('data-task-id');
      if (id && `${id}|${t.getAttribute('role') === 'gridcell' ? Number(t.getAttribute('aria-colindex')) : 0}` === paintedFocus) return;
    }
    // Focus that lands on another row (an AT cursor, a programmatic focus) makes THAT row the roving
    // one; otherwise the rebuild below would snap focus back to the old row.
    const id = e.type === 'focusin' ? (e.target as Element).getAttribute('data-task-id') : null;
    if (id !== null && id !== state.input.focusedTaskId) state = { ...state, input: { ...state.input, focusedTaskId: id as TaskId } };
    render();
  }

  /** (Ticket 2, spec §7.2; scroll-aware since fix #37 spec §4.7) O(1) index arithmetic, not a
   *  per-row scan — safe to call on every `pointerdown` even at 10,000+ rows, since
   *  `ROW_HEIGHT` is constant across all rows regardless of hierarchy indentation. Reads live
   *  `state.input`/`state.options`, never a stale cache from the last `render()` — same
   *  freshness posture `keyboard-nav.ts` already uses for its own `layoutRows()` calls. */
  function hitTestRow(
    clientX: number,
    clientY: number,
  ): { taskId: TaskId; rowIndex: number; hitToggle: boolean; onBar: boolean; onLabel: boolean; columnId?: string } | undefined {
    const rect = canvas.getBoundingClientRect();
    const rtl = state.options.rtl === true;
    // Inside the pinned column the pointer resolves in LABEL space (never a bar hidden underneath).
    const pin = pinnedDistance(labels, rtl, currentLabelColumnWidth, clientX);
    const x = pin ?? layoutX(rtl, clientX - rect.left, rect.width);
    const y = clientY - rect.top;

    // Same logical/CSS-pixel coordinate space paintRows() already uses internally — no DPR
    // conversion needed here (the 2D context is scaled by devicePixelRatio ONCE at paint
    // time; layout math always operates in plain CSS pixels, matching clientX/clientY units).
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) return undefined; // outside canvas entirely
    if (y < HEADER_HEIGHT) return undefined; // header band — not a row

    // Memoized per RenderState (layout is O(rows)); `collapsedIds` is threaded by `dragView` exactly
    // as `renderPixels()` does, so hit-testing and the paint pass cannot disagree about the rows.
    // `canvas` is `position: sticky` and only paints a WINDOW of rows (fix #37): `locateRow` adds
    // back `container.scrollTop`, the offset the paint pass subtracts.
    const g = locateRow({ headerHeight: HEADER_HEIGHT, container }, dragView(), y);
    if (g === undefined) return undefined; // below the last row — empty space
    const row = g.row;

    // Toggle glyph's reserved gutter (spec §6.1/§6.3) — `[LABEL_PADDING_PX + depth *
    // LABEL_INDENT_PX, ... + TOGGLE_GLYPH_GUTTER_PX)`, same x-origin the paint pass draws the
    // glyph at. Only a `hasChildren` row can register a toggle hit.
    const toggleStart = LABEL_PADDING_PX + row.depth * LABEL_INDENT_PX;
    const toggleEnd = toggleStart + TOGGLE_GLYPH_GUTTER_PX;
    // With a grid the toggle only exists inside the name column (a deep row in a narrow one is clipped).
    const grid = state.options.grid;
    const hitToggle = row.hasChildren && x >= toggleStart && x < toggleEnd && (!grid || x < grid.nameWidth);
    // The column under a pointer in the pinned zone, `name` included (edit hooks map it to the label).
    const columnId = pin !== undefined ? grid?.columnAt(pin) : undefined;

    return {
      taskId: row.task.id,
      rowIndex: row.rowIndex,
      hitToggle,
      onBar: pin === undefined && insideBar(g, x, y),
      onLabel: x < currentLabelColumnWidth,
      ...(columnId !== undefined ? { columnId } : {}),
    };
  }

  /**
   * (fix #37, spec §5.2) Scrolls `container` the minimum amount needed so the row at
   * `focusedIndex` is fully within the visible row band, WITHOUT relying on the browser's
   * native focus-scroll-into-view behavior (which `rowEl.focus({ preventScroll: true })`
   * deliberately suppresses further down in `renderPixels()`) — this is the one, deliberate,
   * explicit scroll adjustment instead. No-op when `focusedIndex === -1` (nothing focused, or
   * `rows` is empty) or when the focused row is already fully visible.
   */
  function ensureFocusedRowVisible(
    focusedIndex: number,
    rows: readonly RowLayout[],
    rowHeight: number,
    resolvedViewportHeightPx: number,
  ): void {
    if (focusedIndex === -1) return;
    const row = rows[focusedIndex];
    if (row === undefined) return; // defensive — should be unreachable given a valid index
    const rowTop = row.y;
    const rowBottom = rowTop + rowHeight;
    const viewTop = container.scrollTop;
    const rowBandViewportPx = Math.max(0, resolvedViewportHeightPx - HEADER_HEIGHT);
    const viewBottom = viewTop + rowBandViewportPx;
    if (rowTop < viewTop) {
      container.scrollTop = rowTop;
    } else if (rowBottom > viewBottom) {
      container.scrollTop = rowBottom - rowBandViewportPx;
    }
  }

  function render(): void {
    isRendering = true;
    try {
      renderPixels();
    } finally {
      isRendering = false;
    }
  }

  function layoutFrame(calendar: WorkingCalendar, viewMode: ViewMode, density: Density, day: string): CanvasLayout {
    const optionRange = state.options.timeRange;
    const range = optionRange
      ? {
          start: normalizeDate(optionRange.start, calendar.timezone),
          end: normalizeDate(optionRange.end, calendar.timezone),
        }
      : deriveTimeRange(state.input.tasks, viewMode, calendar);
    return {
      day,
      timeScale: createTimeScale(range, viewMode, calendar),
      // (spec-collapse-expand.md §6.3) — MUST thread `collapsedIds` here, same as `dragView()`:
      // hit-testing and the paint pass must not disagree about the rows.
      rows: layoutRows(state.input.tasks, density, state.input.collapsedIds),
    };
  }

  /** Every bar (dependency arrows reach outside the painted window), computed once per layout. */
  function layoutBars(timeScale: TimeScale, rows: readonly RowLayout[], rowHeight: number): Map<TaskId, TaskBarLayout> {
    const bars = new Map<TaskId, TaskBarLayout>();
    let clampedCount = 0;
    for (const row of rows) {
      bars.set(row.task.id, layoutTaskBar(row.task, timeScale, row, rowHeight, state.input.rollup));
      if (row.task.type !== 'milestone' && timeScale.dateToX(row.task.end) < timeScale.dateToX(row.task.start)) {
        clampedCount++;
      }
    }
    if (clampedCount > 0) {
      // Single summary warning per data change — parity/debuggability with svg-renderer.ts's
      // identical guard, cheap to keep consistent.
      console.warn(
        `@fluxgantt/core canvas-renderer: ${clampedCount} task(s) have end before start — bar width clamped to 0.`,
      );
    }
    return bars;
  }

  function renderPixels(): void {
    const calendar = state.input.calendar ?? DEFAULT_CALENDAR;
    const viewMode = state.options.viewMode ?? DEFAULT_VIEW_MODE;
    const density = state.options.density ?? DEFAULT_DENSITY;
    const locale = state.options.locale ?? DEFAULT_LOCALE;
    // Coerced for the same reason as the SVG renderer: `??` does not guard a non-string.
    const ariaLabel = String(state.options.ariaLabel ?? DEFAULT_ARIA_LABEL).slice(
      0,
      MAX_ARIA_NAME_LENGTH,
    );

    // "Today" is read from the real clock only here, at the DOM boundary — never inside a
    // pure `renderer-base.ts` function.
    const now = getTemporal().Now.zonedDateTimeISO(calendar.timezone);
    const day = now.toPlainDate().toString();
    if (layout?.day !== day) layout = layoutFrame(calendar, viewMode, density, day);
    const { timeScale, rows } = layout;

    // NOTE: `state.timeScale = timeScale` is deliberately NOT assigned here — deferred until
    // after EVERY guard that can still throw has passed (the dimension guard below, AND
    // `computeGridColumns`'s own `MAX_GRID_COLUMNS` guard further down), so `getTimeScale()`
    // never reports a range that was never actually painted
    // (spec-canvas-row-limit-fix.md §5.2, hardened per its own follow-up review).

    const rowHeight = ROW_HEIGHT[density];
    // Host/mixin-supplied widths are untrusted numeric input (security.md: validate, don't
    // propagate) — a `NaN`, Infinity or negative value would poison every x coordinate and the
    // dimension guard below, so it degrades to the default instead. Kept byte-for-byte
    // equivalent to `svg-renderer.ts`'s identical resolution (module-isolation rule, §2.1).
    const requestedLabelWidth = state.options.labelColumnWidth;
    const offsetX =
      requestedLabelWidth !== undefined &&
      Number.isFinite(requestedLabelWidth) &&
      requestedLabelWidth >= 0
        ? requestedLabelWidth
        : LABEL_COLUMN_WIDTH;
    const bodyHeight = rows.length > 0 ? rows[rows.length - 1]!.y + rowHeight : rowHeight;
    const totalWidth = offsetX + timeScale.totalWidth;
    // Full, UNBOUNDED content height (header + every row) — still needed to size the spacer
    // element (so `container` gets a real `scrollHeight`) and as the scroll-range ceiling
    // `ensureFocusedRowVisible()`/`computeVisibleWindow()` operate against below, but is NO
    // LONGER what the canvas backing store itself is sized to (fix #37 — that dependency is
    // exactly what made Canvas mode structurally unreachable above ~2,047 rows).
    const totalHeight = HEADER_HEIGHT + bodyHeight;
    const dpr = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;

    // --- Row virtualization setup (fix #37, spec §4.1-§4.3) --------------------------------
    const resolvedViewportHeightPx = resolveViewportHeightPx(state.options);
    const rowBandViewportPx = Math.max(0, resolvedViewportHeightPx - HEADER_HEIGHT);

    // `focusedTaskId` falls back to the FIRST row when unset — before any keyboard interaction
    // has happened, the grid must still be exactly one native Tab stop (mirrors SVG's
    // identical fallback). Computed early (moved up from its original position near the a11y
    // rebuild below) because `ensureFocusedRowVisible()` needs it right here, at the top of
    // this function, strictly BEFORE `computeVisibleWindow()` runs further down (spec §5.2) —
    // if a keyboard ArrowDown just moved focus past the bottom of the current window, this
    // adjusts `container.scrollTop` FIRST, so the window this frame paints/materializes is the
    // one that actually contains the newly-focused row, not the stale pre-navigation one.
    // Always a visible row, also after the focused one was collapsed away or removed (`rovingIndex`).
    // The focused row's index, for when its task is gone.
    const domRow = a11yLayer.contains(document.activeElement)
      ? Number(document.activeElement!.closest('[data-row-index]')?.getAttribute('data-row-index'))
      : 0;
    const roving = rovingIndex(rows, state.input.tasks, state.input.focusedTaskId, domRow || 0);
    const focusedTaskId = rows[roving]?.task.id;
    const focusedIndex = rows[roving] ? roving : -1;
    // Only auto-scroll to reveal the focused row when focus actually CHANGED since the last
    // render (see `lastFocusedTaskId`'s own comment above) — otherwise a plain scroll/resize-
    // triggered repaint would fight the very scroll it exists to reflect.
    if (focusedTaskId !== lastFocusedTaskId) {
      ensureFocusedRowVisible(focusedIndex, rows, rowHeight, resolvedViewportHeightPx);
    }
    lastFocusedTaskId = focusedTaskId;

    const physicalWidth = Math.round(totalWidth * dpr);
    // Bound to the VIEWPORT, not the full content height — see the `totalHeight` comment
    // above; this is the actual fix for #37.
    const physicalHeight = Math.round(resolvedViewportHeightPx * dpr);

    // --- Guards that can still throw — ALL of them MUST run before any canvas/DOM mutation,
    // before the barByTaskId loop (avoids wasted O(rows) work and a misleading
    // `clampedCount` console.warn firing right before a hard failure), and before
    // `state.timeScale` is assigned (spec-canvas-row-limit-fix.md §5.2/§5.3, hardened): a
    // throw at ANY point below this comment must leave the canvas's prior bitmap, and every
    // other piece of exposed state, entirely untouched (see update()/setOptions() rollback
    // above, which now rolls back `state` as one atomic unit for exactly this reason — a
    // second, independent throw site here, `computeGridColumns`'s own `MAX_GRID_COLUMNS`
    // guard, is not the dimension guard added by this fix, but must be treated identically:
    // both run, and can both throw, before any state mutation). NOTE: `ensureFocusedRowVisible`
    // above may already have written `container.scrollTop` — that is deliberately NOT part of
    // this rollback contract (only the canvas bitmap, `state.input`/`state.options`, and
    // `getTimeScale()` are), since scrolling to reveal the focused row is a harmless,
    // idempotent UI nicety even on a frame that goes on to throw.

    // Dimension guard — height is checked first; both axes are independently checked, but if
    // both overflow simultaneously the error reports 'height' (documented tie-break, not
    // accidental ordering — spec-canvas-row-limit-fix.md §11). Runs UNCHANGED, for every
    // engine, before the WebKit-only branch below (spec-canvas-webkit-dimension-limit.md §7.1
    // — a Chromium (or any other non-WebKit) user must never see a MORE restrictive outcome
    // than today's shipped behavior; this branch only ever ADDS restriction, never removes it).
    if (physicalHeight > MAX_CANVAS_DIMENSION_PX) {
      throw new CanvasDimensionExceededError('height', physicalHeight, MAX_CANVAS_DIMENSION_PX, rows.length, dpr);
    }
    if (physicalWidth > MAX_CANVAS_DIMENSION_PX) {
      throw new CanvasDimensionExceededError('width', physicalWidth, MAX_CANVAS_DIMENSION_PX, rows.length, dpr);
    }

    // WebKit-only area guard (spec-canvas-webkit-dimension-limit.md §5 Option A / §7.1). Only
    // reachable once BOTH Chromium-shaped per-axis checks above have already passed — see the
    // module-level comment above `MAX_CANVAS_AREA_PX_WEBKIT` for the full empirical rationale,
    // including why no separate WebKit per-axis check exists (dominated by the check above).
    // Tie-break order stays height -> width -> area, extending the existing precedent.
    if (isWebKitEngine()) {
      const physicalArea = physicalWidth * physicalHeight;
      if (physicalArea > MAX_CANVAS_AREA_PX_WEBKIT) {
        throw new CanvasDimensionExceededError(
          'area',
          physicalArea,
          MAX_CANVAS_AREA_PX_WEBKIT,
          rows.length,
          dpr,
          { physicalWidth, physicalHeight },
        );
      }
    }

    // `computeGridColumns` has its own independent `MAX_GRID_COLUMNS` guard (anti-DoS,
    // `renderer-base.ts`) that can throw here — unrelated to, and checked after, the
    // dimension guard above, but still strictly before any state mutation/canvas paint.
    const gridColumns = (layout.gridColumns ??= computeGridColumns(timeScale, viewMode, calendar, locale, now));

    // First mutation of exposed state, now that EVERY guard that could still throw has
    // passed — this frame WILL complete successfully from here on.
    state.timeScale = timeScale;
    currentLabelColumnWidth = offsetX;

    const barByTaskId = (layout.bars ??= layoutBars(timeScale, rows, rowHeight));

    const criticalIds = new Set(state.input.criticalPath?.criticalTaskIds ?? []);
    const selectedIds = new Set(state.input.selectedTaskIds ?? []);

    const tokens = resolveDesignTokens(container);

    // --- DOM/backing-store mutation (fix #37, spec §4.1/§4.4) — only now, after every guard
    // above has passed, do we touch container/canvas/spacer geometry. `container` is the real
    // scroll viewport: its own CSS height is bounded to `resolvedViewportHeightPx`, and
    // `overflowY` is set unconditionally (idempotent re-assignment, cheap even every render).
    container.style.height = `${resolvedViewportHeightPx}px`;
    container.style.overflowY = 'auto';
    spacerEl.style.width = '1px';
    spacerEl.style.height = `${totalHeight}px`;

    // Reassigning .width/.height clears the bitmap AND resets any transform, per the
    // HTMLCanvasElement spec — always reassigned even if numerically unchanged, so every
    // render() starts from a truly blank, untransformed canvas (no accumulation bugs).
    canvas.width = physicalWidth;
    canvas.height = physicalHeight;
    canvas.style.width = `${totalWidth}px`;
    canvas.style.height = `${resolvedViewportHeightPx}px`;
    // Defensive — stated explicitly rather than relying silently on width/height-
    // reassignment semantics.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state.options.rtl) applyMirror(ctx, totalWidth);
    // The label canvas is sized with the main one (after every throwing guard, so a failed render never
    // leaves the pair half-updated). Pulled up by its own height so it overlays the first screenful.
    labels.width = Math.round(offsetX * dpr);
    labels.height = physicalHeight;
    labels.style.width = `${offsetX}px`;
    labels.style.height = `${resolvedViewportHeightPx}px`;
    labels.style.marginTop = `-${resolvedViewportHeightPx}px`;

    // Fresh read, taken AFTER `ensureFocusedRowVisible()` may have just written it above —
    // this is the scroll position this frame actually paints/materializes (spec §4.3).
    const scrollTop = container.scrollTop;
    const windowRange = computeVisibleWindow(
      rows,
      { scrollTop, rowBandViewportPx },
      rowHeight,
      CANVAS_VIRTUALIZATION_OVERSCAN_ROWS,
    );
    // `windowRange.endIndex + 1` correctly yields `0` (an empty slice) in the `rows.length ===
    // 0` sentinel case (`{ startIndex: 0, endIndex: -1 }`) — no separate empty-check needed.
    const windowedRows = rows.slice(windowRange.startIndex, windowRange.endIndex + 1);

    // --- Local, unwindowed paints (spec §4.3) — grid/header/divider are painted in the
    // canvas's own bounded LOCAL space (`0..resolvedViewportHeightPx`), never translated: the
    // header must always stay pinned at the visible top regardless of scroll, and the grid's
    // alternating weekend/holiday/today column shading is uniform down every row band, so
    // painting it only across the bounded viewport (rather than the full, unbounded content
    // height) is visually indistinguishable from before.
    paintGrid(ctx, gridColumns, offsetX, resolvedViewportHeightPx, tokens);
    paintHeader(
      ctx,
      computeHeaderTiers(timeScale, viewMode, locale, gridColumns),
      offsetX,
      timeScale.totalWidth,
      tokens,
    );

    // Today marker (spec §9.1) — local/unwindowed for the same reason the three paints above
    // are: it is a VERTICAL rule at a fixed x, so it is scroll-invariant, and its label lives
    // in the header band that stays pinned at the visible top. Painted last of the local
    // group so it crosses over the grid wash rather than under it.
    const todayX = todayLineX(timeScale, now);
    if (todayX !== null) {
      paintTodayLine(ctx, todayX, offsetX, resolvedViewportHeightPx, tokens);
    }

    // --- Hidden ARIA layer rebuild (Ticket 2, spec §5.2; windowing superseded by fix #37 §5.1)
    // Captured BEFORE the full rebuild below destroys every existing row element — the gate
    // that prevents this render pass from ever STEALING focus during a purely programmatic/
    // headless mutation: focus is only ever RESTORED, never newly grabbed.
    // A focused grid column header (`withGrid`) is not a row: it survives the rebuild (re-focused by id
    // below), is never replaced by the row focus, and gets its own ring from the grid painter.
    const active = document.activeElement;
    const headFocus = a11yLayer.contains(active) && active?.getAttribute('role') === 'columnheader' ? active.getAttribute('data-column-id') : null;
    const hadFocusInside = a11yLayer.contains(active) && headFocus === null;
    // A focused grid cell (its aria-colindex, 0 = none) is re-focused below on the FOCUSED row, so Up/Down keep
    // the column and a repaint never drops cell mode. The column that really got focus again gets the ring.
    const cellFocus = hadFocusInside && active?.getAttribute('role') === 'gridcell' ? Number(active.getAttribute('aria-colindex')) : 0;
    let cellFocusCol = 0;
    // What this paint shows of the focus, so a focusin that would paint the same thing is skipped (see `handleFocusChange`).
    paintedFocus = headFocus !== null ? `h${headFocus}` : hadFocusInside ? `${focusedTaskId}|${cellFocus}` : '';

    // Reuses the EXACT SAME `windowRange`/`windowedRows` the paint pass above just computed —
    // ONE shared window per render, not two independently-computed ones (spec §5.1). Only
    // build DOM rows for `windowedRows`, NOT every row in `rows`. `aria-rowcount` below still
    // reports the FULL `rows.length` (true grid size, unaffected by windowing); only DOM-node
    // *construction* is windowed. Degrades safely when `rows.length === 0`: `windowedRows` is
    // `[]` (see the comment above `windowedRows`), so the row-building loop simply doesn't run
    // — identical end state to the unwindowed code.
    while (a11yLayer.firstChild) a11yLayer.removeChild(a11yLayer.firstChild);

    // `treegrid` vs `grid` — mirrors svg-renderer.ts's rule exactly (see the long comment at
    // its own `setAttribute('role', ...)` call for why `aria-expanded` forces `treegrid`, and
    // why a flat project still gets a plain `grid`). Derived from the FULL `rows`, not the
    // windowed slice: the root role describes the whole grid, and must not flicker between
    // `grid` and `treegrid` as the user scrolls a container row band in and out of view.
    const isTree = isTreeLayout(rows);
    a11yLayer.setAttribute('role', isTree ? 'treegrid' : 'grid');
    // With a grid the header is `aria-rowindex` 1, so the data rows start at 2 (as in the SVG treegrid).
    const grid = state.options.grid;
    const first = grid ? 2 : 1;
    a11yLayer.setAttribute('aria-rowcount', String(rows.length + first - 1));
    if (grid) a11yLayer.setAttribute('aria-colcount', String(grid.colCount));
    else a11yLayer.removeAttribute('aria-colcount');
    grid?.appendHeader(a11yLayer);
    a11yLayer.setAttribute('aria-multiselectable', 'true');
    a11yLayer.setAttribute('aria-label', ariaLabel);

    // The roving-tabindex row is ALWAYS materialized, even after a far scroll leaves it outside
    // the window (spec-canvas-row-virtualization.md §4.2): dropping it would lose DOM focus and
    // leave zero tabindex="0" rows (no Tab stop). It is kept in rowIndex order (before or after
    // the window) so DOM order and `aria-rowindex` stay monotonic; the layer is visually hidden,
    // so a gap in the sequence has no visual effect.
    const focusedRow = focusedIndex >= 0 ? rows[focusedIndex] : undefined;
    const outsideWindow =
      focusedRow !== undefined &&
      (focusedIndex < windowRange.startIndex || focusedIndex > windowRange.endIndex);
    const a11yRows =
      focusedRow === undefined || !outsideWindow
        ? windowedRows
        : focusedIndex < windowRange.startIndex
          ? [focusedRow, ...windowedRows]
          : [...windowedRows, focusedRow];

    for (const row of a11yRows) {
      const isSelected = selectedIds.has(row.task.id);
      const isCritical = criticalIds.has(row.task.id);

      const rowEl = document.createElement('div');
      // Deliberately a DIFFERENT class than SVG's `.fg-timeline__row` (own `fg-timeline-canvas__`
      // prefix — mirrors the `.fg-timeline-canvas` vs `.fg-timeline` split above) — this layer is
      // never meant to be styled directly, so it must not accidentally pick up host/theme CSS
      // written against the real visible SVG chart's classes. The shared interaction modules
      // (`selection.ts`, `keyboard-nav.ts`) never rely on these class names — they use the
      // `[data-row-index]`/`[data-task-id]` attribute contract instead, which is identical
      // between both renderers.
      rowEl.className = 'fg-timeline-canvas__row';
      rowEl.setAttribute('role', 'row');
      rowEl.setAttribute('data-row-index', String(row.rowIndex));
      rowEl.setAttribute('data-task-id', row.task.id);
      rowEl.setAttribute('aria-rowindex', String(row.rowIndex + first));
      rowEl.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      rowEl.setAttribute('tabindex', row.task.id === focusedTaskId ? '0' : '-1');
      // (spec-collapse-expand.md §6.3) — mirrors svg-renderer.ts's rule exactly: omit entirely
      // on a leaf row (WAI-ARIA: a non-expandable node must not carry `aria-expanded="false"`).
      if (row.hasChildren) {
        rowEl.setAttribute('aria-expanded', String(!row.isCollapsed));
      }
      // `aria-level` — 1-based depth, mirroring svg-renderer.ts exactly (see the rationale at
      // its own `aria-level` call: same `isTree` gate as `aria-expanded`, but emitted on every
      // row of a tree rather than only expandable ones). `row.depth` comes from the FULL-tree
      // walk in `layoutRows`, so windowing cannot distort it: a row scrolled into view reports
      // the same level it would in an unwindowed render.
      if (isTree) {
        rowEl.setAttribute('aria-level', String(row.depth + 1));
      }

      const cellEl = document.createElement('div');
      cellEl.className = 'fg-timeline-canvas__row-cell';
      cellEl.setAttribute('role', 'gridcell');

      const labelEl = document.createElement('span');
      labelEl.className = 'fg-timeline-canvas__row-label';
      // SECURITY: `task.name` is untrusted host-app data — textContent only, never innerHTML
      // or a template string assembled into markup (security.md §1, spec §9).
      labelEl.textContent = row.task.name;

      const taskEl = document.createElement('div');
      // Whitelist `task.type` before folding it into a class token — fall back to the `task`
      // modifier for any value that isn't a known TaskKind, so untrusted data can't inject an
      // arbitrary extra class (CSS-token spoofing).
      const kindClass = isKnownTaskKind(row.task.type) ? row.task.type : 'task';
      const classNames = ['fg-timeline-canvas__task', `fg-timeline-canvas__task--${kindClass}`];
      if (isCritical) classNames.push('fg-timeline-canvas__task--critical');
      if (isSelected) classNames.push('fg-timeline-canvas__task--selected');
      taskEl.className = classNames.join(' ');
      // `task.id` is a branded TaskId (developer-controlled, not free-text host input) — safe
      // as an attribute value via setAttribute regardless.
      taskEl.setAttribute('data-task-id', row.task.id);
      taskEl.setAttribute(
        'aria-label',
        buildTaskAriaLabel(
          row.task,
          isCritical,
          isSelected,
          calendar,
          locale,
          state.input.rollup?.get(row.task.id),
          state.options.messages,
        ),
      );

      cellEl.appendChild(labelEl);
      cellEl.appendChild(taskEl);
      rowEl.appendChild(cellEl);
      grid?.appendCells(rowEl, row);
      a11yLayer.appendChild(rowEl);
    }

    // Canvas itself is now purely decorative — all semantic content lives in `a11yLayer`
    // (Ticket 1's `role="img"`/`aria-label` stopgap is superseded, not layered on top of).
    canvas.setAttribute('aria-hidden', 'true');
    canvas.removeAttribute('role');
    canvas.removeAttribute('aria-label');

    if (headFocus !== null) {
      for (const h of a11yLayer.querySelectorAll<HTMLElement>('[role=columnheader]')) {
        if (h.getAttribute('data-column-id') === headFocus) h.focus({ preventScroll: true });
      }
    }
    if (hadFocusInside && focusedTaskId !== undefined) {
      // Attribute-only selector (not `.fg-timeline-canvas__row[...]`) — `data-task-id` alone is
      // already unique within this layer, and staying attribute-only keeps this lookup decoupled
      // from the class-naming choice above.
      const rowEl = a11yLayer.querySelector<HTMLElement>(
        `[data-task-id="${cssEscapeAttr(focusedTaskId)}"]`,
      );
      // Fires focusin/focusout synchronously — SAFE, `isRendering` is still true here (set by
      // the outer render() wrapper), so handleFocusChange() no-ops instead of recursing.
      const cell = cellFocus ? rowEl?.querySelector<HTMLElement>(`[role=gridcell][aria-colindex="${cellFocus}"]`) : null;
      cell?.setAttribute('tabindex', '-1');
      (cell ?? rowEl)?.focus({ preventScroll: true });
      cellFocusCol = cell ? cellFocus : 0;
    }

    // --- Windowed paints (spec §4.3) — dependencies/rows/focus-ring are painted inside ONE
    // translated save/restore block. `translate(0, HEADER_HEIGHT - scrollTop)` maps
    // content-space y (unchanged `row.y`/`bar.y`, straight from `layoutRows()`/
    // `layoutTaskBar()`) into the canvas's own bounded local space — so `offsetY` is passed as
    // `0` to every call below; the translate now encodes both the header offset AND the scroll
    // offset that `offsetY` alone used to contribute in the unwindowed/unbounded version of
    // this function. `paintDependencies` still receives the FULL `barByTaskId` (built from the
    // full, unwindowed `rows` above, not `windowedRows`) — a dependency arrow can span across
    // the window boundary (e.g. one endpoint currently scrolled out of view); the canvas's own
    // bounded physical rect already clips anything painted outside it for free (no explicit
    // `ctx.clip()` call needed), so this stays cheap regardless of how many dependencies exist.
    const showFocus = hadFocusInside && !pointerFocus;
    const focusRowY = showFocus ? rows[focusedIndex]?.y : undefined;
    ctx.save();
    try {
      // Clip to the row band BEFORE translating (clip is in the untransformed space): the
      // header is painted earlier and pinned, so scrolled rows/bars/arrows/focus ring must not
      // paint into y < HEADER_HEIGHT and cover its labels.
      ctx.beginPath();
      ctx.rect(0, HEADER_HEIGHT, totalWidth, resolvedViewportHeightPx - HEADER_HEIGHT);
      ctx.clip();
      ctx.translate(0, HEADER_HEIGHT - scrollTop);
      paintDependencies(ctx, state.input.dependencies, barByTaskId, rowHeight, offsetX, 0, tokens);
      paintRows(
        ctx,
        windowedRows,
        barByTaskId,
        criticalIds,
        selectedIds,
        rowHeight,
        offsetX,
        0,
        tokens,
        state.input.rollup,
        false,
      );
      // Always the LAST paint step (spec §8.2) — drawn on top of everything else, so the ring
      // is never obscured by a bar, dependency arrow, or critical-path dash.
      const focusBar = focusedTaskId !== undefined ? barByTaskId.get(focusedTaskId) : undefined;
      paintFocusRing(ctx, focusBar, showFocus && !cellFocusCol, offsetX, 0, tokens);
      // Row focus frame (spec-focus-visible-offscreen.md): the whole row band, so focus stays visible
      // when the bar is scrolled away. The label-canvas copy below covers the pinned column.
      paintFocusRow(ctx, focusRowY, 0, totalWidth, rowHeight, tokens);
    } finally {
      ctx.restore();
    }

    // --- Label column (the pinned sibling canvas): the windowed row labels and toggles, clipped to the
    // row band so rows never paint into the corner, then the divider on top so a long name cannot
    // overpaint it. Mirrored about ITS OWN width.
    paintedScrollTop = scrollTop;
    if (offsetX > 0) {
      labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (state.options.rtl) applyMirror(labelCtx, offsetX);
      // The grid's header band and column dividers go first, so the row focus frame below has no gaps.
      grid?.paintHeader(labelCtx, resolvedViewportHeightPx, tokens, headFocus ?? undefined);
      labelCtx.save();
      try {
        labelCtx.beginPath();
        labelCtx.rect(0, HEADER_HEIGHT, offsetX, resolvedViewportHeightPx - HEADER_HEIGHT);
        labelCtx.clip();
        labelCtx.translate(0, HEADER_HEIGHT - scrollTop);
        if (grid) {
          // The name and its toggle are clipped to the name column inside `paintRowLabel`; the cells follow.
          paintRowLabels(labelCtx, windowedRows, rowHeight, 0, tokens, grid);
          for (const row of windowedRows) grid.paintRow(labelCtx, row, row.y, rowHeight, tokens);
        } else {
          paintRowLabels(labelCtx, windowedRows, rowHeight, 0, tokens);
        }
        // Before the divider, which stays last; the closing edge falls outside the bitmap (open at the divider side).
        paintFocusRow(labelCtx, focusRowY, 0, offsetX + tokens.taskFocusWidth, rowHeight, tokens);
        const cellY = cellFocusCol ? rows[focusedIndex]?.y : undefined;
        if (cellY !== undefined) grid?.paintCell(labelCtx, cellY, rowHeight, cellFocusCol - 1, tokens);
      } finally {
        labelCtx.restore();
      }
      // Pixel-snapped inside the box so the stroke is not half-clipped at the canvas edge.
      paintLabelDivider(labelCtx, offsetX - 0.5, resolvedViewportHeightPx, tokens);
    }
    syncPin();
    dragTokens = tokens;
    drag?.onRender();
  }
}

// --- Paint primitives (drawing only — no layout math) -----------------------------------

export function paintGrid(
  ctx: CanvasRenderingContext2D,
  columns: readonly GridColumn[],
  offsetX: number,
  // (fix #37) the canvas's own BOUNDED viewport height, not the full/unbounded content
  // height — see the call site's comment in `renderPixels()` for why this is correct.
  viewportHeightPx: number,
  tokens: DesignTokens,
): void {
  ctx.save();
  try {
    for (const col of columns) {
      const x = col.x + offsetX;
      if (col.isToday || col.isHoliday || col.isWeekend) {
        const fill = col.isToday ? tokens.gridToday : col.isHoliday ? tokens.gridHoliday : tokens.gridWeekend;
        ctx.fillStyle = fill;
        ctx.fillRect(x, 0, col.width, viewportHeightPx);
      }
      ctx.strokeStyle = tokens.gridLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, viewportHeightPx);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
}

export function paintHeader(
  ctx: CanvasRenderingContext2D,
  tiers: HeaderTiers,
  offsetX: number,
  timelineWidth: number,
  tokens: DesignTokens,
): void {
  ctx.save();
  try {
    ctx.fillStyle = tokens.bgSubtle;
    ctx.fillRect(offsetX, 0, timelineWidth, HEADER_HEIGHT);

    ctx.fillStyle = tokens.fgMuted;
    ctx.font = TASK_LABEL_FONT;
    ctx.textBaseline = 'middle';
    // Label is Temporal/Intl-formatted (never user input), but fillText is
    // injection-safe by construction regardless — consistent no-markup-sink policy.
    ctx.textAlign = 'left';
    for (const l of tiers.upper) fillTextAt(ctx, l.text, offsetX + l.x, 8);
    ctx.textAlign = 'center';
    for (const l of tiers.lower) fillTextAt(ctx, l.text, offsetX + l.x, 24);
    ctx.textAlign = 'start'; // restore default before the divider stroke below (defensive)

    ctx.strokeStyle = tokens.borderStrong;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(offsetX, HEADER_HEIGHT);
    ctx.lineTo(offsetX + timelineWidth, HEADER_HEIGHT);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

/**
 * Canvas twin of `svg-renderer.ts`'s `renderTodayLine`: a full-height rule at the current
 * instant (spec §9.1). `x` is CONTENT space from `todayLineX`; `offsetX` is added here, as
 * everywhere else in this file. There is no text label — it did not fit the gzip budget, and
 * golden rule 5 says shrink the feature rather than the budget.
 *
 * Complements — never replaces — `paintGrid`'s `--fg-grid-today` column wash: that is a
 * `fillRect` saying "this DAY is today", this is a `stroke` saying "we are HERE within it".
 * At `viewMode: 'year'` (1 px/day) the wash is a hairline and this is the only legible signal.
 *
 * The canvas 2D context is one shared mutable state machine, so every property touched here
 * (`strokeStyle`, `lineWidth`, `lineDash`) is confined to a `save()`/`try`/`finally restore()`
 * pair — no paint after this one may inherit a 2px-wide solid red stroke from it.
 */
export function paintTodayLine(
  ctx: CanvasRenderingContext2D,
  x: number,
  offsetX: number,
  // The canvas's own BOUNDED viewport height — see `paintGrid`'s identical param.
  viewportHeightPx: number,
  tokens: DesignTokens,
): void {
  ctx.save();
  try {
    const lineX = x + offsetX;
    ctx.strokeStyle = tokens.taskCritical;
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(lineX, 0);
    ctx.lineTo(lineX, viewportHeightPx);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

export function paintLabelDivider(
  ctx: CanvasRenderingContext2D,
  offsetX: number,
  // (fix #37) the canvas's own BOUNDED viewport height — see `paintGrid`'s identical param.
  viewportHeightPx: number,
  tokens: DesignTokens,
): void {
  ctx.save();
  try {
    ctx.strokeStyle = tokens.border;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(offsetX, 0);
    ctx.lineTo(offsetX, viewportHeightPx);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

export function paintRows(
  ctx: CanvasRenderingContext2D,
  rows: readonly RowLayout[],
  barByTaskId: ReadonlyMap<TaskId, TaskBarLayout>,
  criticalIds: ReadonlySet<TaskId>,
  selectedIds: ReadonlySet<TaskId>,
  rowHeight: number,
  offsetX: number,
  offsetY: number,
  tokens: DesignTokens,
  rollup: ReadonlyMap<TaskId, RolledUpRow> | undefined,
  // `false` paints bars only: the live Canvas paints labels on the pinned label canvas instead.
  labels = true,
  grid?: CanvasGridPainter,
): void {
  for (const row of rows) {
    const bar = barByTaskId.get(row.task.id);
    if (!bar) continue;

    // Label paint (per row, BEFORE the bar — same append order as svg-renderer.ts's
    // `cell.appendChild(label)` then `cell.appendChild(renderTaskBar(...))`, though the
    // regions don't spatially overlap so paint order has no visible effect; kept identical
    // purely for call-log/parity consistency with the SVG file's structure).
    if (labels) {
      paintRowLabel(ctx, row, rowHeight, offsetY, tokens, grid);
      grid?.paintRow(ctx, row, offsetY + row.y, rowHeight, tokens);
    }

    const isCritical = criticalIds.has(row.task.id);
    const isSelected = selectedIds.has(row.task.id);
    paintTaskBar(
      ctx,
      row.task,
      bar,
      offsetX,
      offsetY,
      isCritical,
      isSelected,
      tokens,
      rollup?.get(row.task.id),
    );
  }
}

/** The label half of `paintRows` for every row: the text and, for a summary row, the toggle glyph.
 *  Painted on the pinned label canvas; nothing here depends on `offsetX` or on the horizontal scroll. */
export function paintRowLabels(
  ctx: CanvasRenderingContext2D,
  rows: readonly RowLayout[],
  rowHeight: number,
  offsetY: number,
  tokens: DesignTokens,
  grid?: CanvasGridPainter,
): void {
  for (const row of rows) paintRowLabel(ctx, row, rowHeight, offsetY, tokens, grid);
}

function paintRowLabel(
  ctx: CanvasRenderingContext2D,
  row: RowLayout,
  rowHeight: number,
  offsetY: number,
  tokens: DesignTokens,
  grid?: CanvasGridPainter,
): void {
  // With a grid the name and its toggle stay inside the name column (a deep toggle must not reach the next one).
  if (grid) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, offsetY + row.y, grid.nameWidth, rowHeight);
    ctx.clip();
  }
  ctx.save();
  try {
    ctx.fillStyle = tokens.fg;
    // COMPILE-TIME CONSTANT — see §6, never built from task data.
    ctx.font = TASK_LABEL_FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'start';
    // SECURITY: `task.name` is untrusted host-app data — passed ONLY as fillText's
    // literal text argument, never concatenated into `ctx.font` or any other property.
    // (spec-collapse-expand.md §6.1) — uniform gutter reservation applied to EVERY row
    // (mirrors svg-renderer.ts's identical `TOGGLE_GLYPH_GUTTER_PX` shift), so label text
    // stays column-aligned across sibling leaf/summary rows at the same depth.
    fillTextAt(
      ctx,
      grid ? grid.nameText(row) : row.task.name,
      LABEL_PADDING_PX + row.depth * LABEL_INDENT_PX + TOGGLE_GLYPH_GUTTER_PX,
      offsetY + row.y + rowHeight / 2,
    );
  } finally {
    ctx.restore();
  }

  if (row.hasChildren) {
    paintRowToggle(ctx, row, offsetY, rowHeight, tokens);
  }
  if (grid) ctx.restore();
}

/** Pixel-space collapse/expand toggle glyph (spec-collapse-expand.md §6.1/§6.3) — a small
 *  triangle, drawn using the exact same `TOGGLE_GLYPH_SIZE_PX`/`TOGGLE_GLYPH_GUTTER_PX`
 *  constants svg-renderer.ts uses, so a screenshot-diff between the two renderers for the
 *  same dataset shows matching glyph position. Only called for rows where `row.hasChildren`.
 *  No task-derived string content painted here — zero new injection surface (security.md). */
function paintRowToggle(
  ctx: CanvasRenderingContext2D,
  row: RowLayout,
  offsetY: number,
  rowHeight: number,
  tokens: DesignTokens,
): void {
  const size = TOGGLE_GLYPH_SIZE_PX;
  const cx = LABEL_PADDING_PX + row.depth * LABEL_INDENT_PX + size / 2;
  const cy = offsetY + row.y + rowHeight / 2;
  const half = size / 2;
  ctx.save();
  try {
    ctx.fillStyle = tokens.fgMuted;
    ctx.beginPath();
    if (row.isCollapsed) {
      // Right-pointing triangle (collapsed).
      ctx.moveTo(cx - half, cy - half);
      ctx.lineTo(cx + half, cy);
      ctx.lineTo(cx - half, cy + half);
    } else {
      // Down-pointing triangle (expanded).
      ctx.moveTo(cx - half, cy - half);
      ctx.lineTo(cx + half, cy - half);
      ctx.lineTo(cx, cy + half);
    }
    ctx.closePath();
    ctx.fill();
  } finally {
    ctx.restore();
  }
}

/** Mandatory `save()`/`restore()` discipline (§5.3) — prevents Canvas's persistent context
 *  state (dash pattern, stroke style, line width) from leaking between tasks, a bug class
 *  with no SVG equivalent (each SVG element carries its own attributes independently; a
 *  `<canvas>` 2D context is one shared, mutable state machine). */
function paintTaskBar(
  ctx: CanvasRenderingContext2D,
  task: Task,
  bar: TaskBarLayout,
  offsetX: number,
  offsetY: number,
  isCritical: boolean,
  isSelected: boolean,
  tokens: DesignTokens,
  rolled: RolledUpRow | undefined,
): void {
  const x = bar.x + offsetX;
  const y = bar.y + offsetY;

  ctx.save();
  try {
    // SECURITY: `fill` is EITHER the whitelist-validated `task.color` OR a hardcoded/
    // token-resolved default — `task.color`'s raw string NEVER reaches `ctx.fillStyle` (§6).
    const fill = validateTaskColor(task.color) ?? (task.type === 'milestone' ? tokens.taskMilestone : tokens.taskDefault);
    ctx.fillStyle = fill;

    if (task.type === 'milestone') {
      const cx = x + bar.width / 2;
      const cy = y + bar.height / 2;
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      // Square, rotated 45° == SVG's diamond. Geometry stays a plain rect drawn relative to
      // the translated/rotated origin.
      ctx.beginPath();
      ctx.rect(-bar.width / 2, -bar.height / 2, bar.width, bar.height);
      ctx.fill();
      if (isCritical) {
        strokeCriticalOutline(ctx, -bar.width / 2, -bar.height / 2, bar.width, bar.height, tokens);
      }
      // No manual transform reset needed — restore() below undoes translate/rotate.
    } else {
      drawRoundedRect(ctx, x, y, bar.width, bar.height, 3);
      ctx.fill();
      if (isCritical) {
        strokeCriticalOutline(ctx, x, y, bar.width, bar.height, tokens);
      }

      // Completed portion (`.fg-task__progress`'s Canvas counterpart), painted over the bar and
      // under the selection outline — the same z-order as SVG's append order. Milestones are
      // excluded by `progressFillWidth` itself, so this lives in the non-milestone branch where
      // the context is also free of the diamond's rotated frame.
      // `fillStyle` is mutated inside the enclosing save()/restore() pair, so nothing leaks to
      // the next task.
      const progressWidth = progressFillWidth(task, bar, rolled);
      if (progressWidth > 0) {
        ctx.fillStyle = tokens.taskCompleted;
        drawRoundedRect(ctx, x, y, progressWidth, bar.height, 3);
        ctx.fill();
      }
    }
  } finally {
    // ALWAYS restore, even if the isCritical branch mutated setLineDash — save() above
    // snapshots dash/stroke/transform state, restore() undoes it unconditionally.
    ctx.restore();
  }

  if (isSelected) {
    paintSelectionOutline(ctx, x, y, bar.width, bar.height, tokens);
  }
}

/** Called INSIDE the same `save()`/`restore()` pair as the fill in `paintTaskBar` above. */
function strokeCriticalOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  tokens: DesignTokens,
): void {
  drawRoundedRect(ctx, x, y, width, height, 3);
  ctx.strokeStyle = tokens.taskCritical;
  ctx.lineWidth = tokens.taskCriticalStrokeWidth;
  // A11y: dashed, NOT color-alone — matches SVG's stroke-dasharray.
  ctx.setLineDash([...tokens.taskCriticalDash]);
  ctx.stroke();
}

/** Own `save()`/`restore()` pair, drawn as a second, larger, non-dashed outset rect —
 *  mirrors SVG's separate `outline` box-model property, so critical + selected compose
 *  without collision. */
function paintSelectionOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  tokens: DesignTokens,
): void {
  ctx.save();
  try {
    const o = tokens.taskSelectedOffset;
    drawRoundedRect(ctx, x - o, y - o, width + 2 * o, height + 2 * o, 3);
    ctx.strokeStyle = tokens.taskSelected;
    ctx.lineWidth = tokens.taskSelectedWidth;
    // Explicit — must NOT inherit a dash pattern from anything else.
    ctx.setLineDash([]);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

/**
 * Focus ring (Ticket 2, spec §8.2) — a solid, distinctly-colored/toned outline around the
 * focused task's bar, painted LAST so it always sits on top of everything else. `bar` is
 * `undefined` when nothing is focused, or when `focusedTaskId` no longer resolves in the
 * current row set (e.g. just filtered/removed) — both are silent no-ops, never a throw.
 * Solid stroke (NOT dashed, unlike the critical-path outline) — a third, independent visual
 * signal from both critical (dashed) and selected (solid, different token/offset), so all
 * three compose without visual collision (matches SVG's three-independent-signals model).
 */
function paintFocusRing(
  ctx: CanvasRenderingContext2D,
  bar: TaskBarLayout | undefined,
  hadFocusInside: boolean,
  offsetX: number,
  offsetY: number,
  tokens: DesignTokens,
): void {
  if (!hadFocusInside || bar === undefined) return;
  const x = bar.x + offsetX;
  const y = bar.y + offsetY;

  ctx.save();
  try {
    ctx.strokeStyle = tokens.taskFocus;
    ctx.lineWidth = tokens.taskFocusWidth;
    ctx.setLineDash([]);
    drawRoundedRect(ctx, x - 2, y - 2, bar.width + 4, bar.height + 4, 3);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

/** Row focus frame: a stroked rect inset by half the line so the stroke fills the band exactly. */
function paintFocusRow(
  ctx: CanvasRenderingContext2D,
  y: number | undefined,
  x: number,
  width: number,
  rowHeight: number,
  tokens: DesignTokens,
): void {
  if (y === undefined) return;
  const w = tokens.taskFocusWidth;
  ctx.save();
  try {
    ctx.strokeStyle = tokens.taskFocus;
    ctx.lineWidth = w;
    ctx.setLineDash([]);
    ctx.strokeRect(x + w / 2, y + w / 2, width - w, rowHeight - w);
  } finally {
    ctx.restore();
  }
}

/**
 * Dependency arrows — hand-drawn arrowhead (§5.4). Canvas has no `<marker>` concept.
 * `layoutDependencyPath` returns the same elbow-routed `points` array SVG already consumes;
 * paint as a polyline, then hand-draw a small filled triangle at the final point, oriented
 * from the last segment's axis-aligned direction (all segments are strictly horizontal or
 * vertical, so direction is a simple sign check, never a diagonal).
 */
export function paintDependencies(
  ctx: CanvasRenderingContext2D,
  dependencies: readonly Dependency[],
  barByTaskId: ReadonlyMap<TaskId, TaskBarLayout>,
  rowHeight: number,
  offsetX: number,
  offsetY: number,
  tokens: DesignTokens,
): void {
  for (const dep of dependencies) {
    // Unknown dependency type from untrusted data — skip, same resilience posture as a
    // dangling reference.
    if (!isKnownDependencyType(dep.type)) continue;
    const fromBar = barByTaskId.get(dep.from);
    const toBar = barByTaskId.get(dep.to);
    // Dangling dependency reference — skip rather than throw, same resilience posture as
    // svg-renderer.ts's `renderDependencies`.
    if (!fromBar || !toBar) continue;

    const layout = layoutDependencyPath(dep, fromBar, toBar, rowHeight);
    const points = layout.points.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }));
    if (points.length < 2) continue;

    ctx.save();
    try {
      ctx.strokeStyle = tokens.depLine;
      ctx.lineWidth = 1;
      // Explicit reset — dependencies are never dashed, must not inherit from a previous
      // critical-task paint call earlier in the same render pass.
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(points[0]!.x, points[0]!.y);
      for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.stroke();

      const last = points[points.length - 1]!;
      const prev = points[points.length - 2]!;
      // Exactly one of dx/dy is nonzero — all segments are axis-aligned.
      const dx = Math.sign(last.x - prev.x);
      const dy = Math.sign(last.y - prev.y);
      drawArrowheadTriangle(ctx, last, dx, dy, tokens.depLine);
    } finally {
      ctx.restore();
    }
  }
}

/** ~`ARROWHEAD_SIZE_PX`-wide filled triangle at `tip`, pointing along `(dx, dy)` (exactly
 *  one nonzero, per `layoutDependencyPath`'s axis-aligned segments). */
function drawArrowheadTriangle(
  ctx: CanvasRenderingContext2D,
  tip: { readonly x: number; readonly y: number },
  dx: number,
  dy: number,
  fill: string,
): void {
  const s = ARROWHEAD_SIZE_PX;
  // Base point, offset backward along the direction of travel from the tip.
  const baseX = tip.x - dx * s;
  const baseY = tip.y - dy * s;
  // Perpendicular offset for the two base corners.
  const perpX = dy * (s / 2);
  const perpY = dx * (s / 2);

  ctx.save();
  try {
    ctx.fillStyle = fill;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(baseX + perpX, baseY + perpY);
    ctx.lineTo(baseX - perpX, baseY - perpY);
    ctx.closePath();
    ctx.fill();
  } finally {
    ctx.restore();
  }
}
