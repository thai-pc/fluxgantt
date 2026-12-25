// SVG renderer (spec-svg-renderer.md §1.1, §3). DOM-specific: calls into
// `renderer-base.ts` for all layout math, then paints the result with
// `document.createElementNS`/`setAttribute`/`el.style.setProperty`. Contains NO layout
// math of its own — every position/size number comes from `renderer-base.ts`, every
// date/calendar fact comes from `compute/working-calendar.ts`.
//
// SECURITY (security.md, spec §8 — read before touching this file): `task.name` is the
// only free-form string rendered as text in v1, and it is ALWAYS written as a string through
// `Element.append(String(...))` (which creates a Text node and never parses markup) — never
// `innerHTML`, never a template string assembled into markup. `task.color` is only ever used after `validateTaskColor()` accepts it.
// `<marker>` ids are compile-time constants, never derived from task/user data.
import { getTemporal } from '../internal/temporal.js';
import { DEFAULT_CALENDAR, normalizeDate } from '../compute/working-calendar.js';
import {
  ROW_HEIGHT,
  TOGGLE_GLYPH_SIZE_PX,
  TOGGLE_GLYPH_GUTTER_PX,
  createTimeScale,
  computeGridColumns,
  computeHeaderTiers,
  HEADER_FONT_PX,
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
  anchorOf,
  buildTaskAriaLabel,
  retainDateLabels,
  type GanttMessages,
  type RolledUpRow,
  type RowLayout,
  type TaskBarLayout,
  type TimeScale,
} from './renderer-base.js';
import type { InteractiveRendererHandle } from './interactive-renderer-handle.js';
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

/**
 * The data the SVG renderer paints: tasks, dependencies and the view settings.
 *
 * @beta
 */
export interface SvgRendererInput {
  readonly tasks: readonly Task[];
  readonly dependencies: readonly Dependency[];
  /** Optional — output of `computeCriticalPath()` called by the caller. `undefined` =
   *  no task painted as critical. */
  readonly criticalPath?: CriticalPathResult;
  /** Default `DEFAULT_CALENDAR` — used to shade weekend/holiday columns. */
  readonly calendar?: WorkingCalendar;
  /** Optional — ids currently selected (already the FULL flattened set, descendants
   *  included). `undefined`/omitted = nothing selected. Mirrors `criticalPath` as an
   *  array-at-the-boundary, `Set` internally (see render()). */
  readonly selectedTaskIds?: readonly TaskId[];
  /** Optional — the task id whose row currently has keyboard focus (roving tabindex,
   *  spec-keyboard-nav.md §4.5). `undefined` = no keyboard interaction has happened yet;
   *  the renderer falls back to the first row so the grid remains exactly one native Tab
   *  stop even before any arrow key has been pressed. */
  readonly focusedTaskId?: TaskId | undefined;
  /** Optional — ids currently collapsed (spec-collapse-expand.md §6.2). `undefined`/omitted
   *  = nothing collapsed. A collapsed id whose task has no children has no effect (mirrors
   *  `layoutRows()`'s own `hasChildren` gate on `isCollapsed`). */
  readonly collapsedIds?: ReadonlySet<TaskId>;
  /** Optional — output of `computeRollup()` called by the caller, exactly like `criticalPath`
   *  is the caller's `computeCriticalPath()` output. A parent row with an entry is drawn at its
   *  aggregate span and announces its aggregate progress instead of its authored values;
   *  everything else renders unchanged. `undefined`/omitted = no rollup, byte-identical to the
   *  pre-B2 behavior. `RollupResult` is structurally assignable to `RolledUpRow`, so the map
   *  passes straight through with no adapter (spec-summary-rollup.md Ticket B2). */
  readonly rollup?: ReadonlyMap<TaskId, RolledUpRow>;
  /** Optional data revision token. Equal tokens across two `update()` calls assert that `tasks`,
   *  `dependencies`, `criticalPath`, `calendar`, `collapsedIds` and `rollup` are semantically
   *  unchanged, so only the rows whose selection/focus state changed are rebuilt. Absent = always a
   *  full render (the safe default). A caller that passes it must bump it on every other change.
   *  A selection or focus change no longer repaints the rest of the chart, so mutating a task object
   *  in place, or the clock crossing local midnight (the today wash and rule), shows only after the
   *  next full render: call `refresh()`. */
  readonly rev?: number;
}

/**
 * Presentation options for the SVG renderer (labels, theme tokens, density, callbacks).
 *
 * @beta
 */
export interface SvgRendererOptions {
  readonly viewMode?: ViewMode; // default 'week'
  readonly density?: Density; // default 'default'
  /** Visible date range. Omitted → inferred from min(start)..max(end) of `tasks` + padding. */
  readonly timeRange?: { readonly start: DateInput; readonly end: DateInput };
  /** Locale for date labels (Temporal + Intl formatting). Default 'en'. */
  readonly locale?: string;
  /** Width (px) of the left label column. Default `LABEL_COLUMN_WIDTH` (160). Set by
   *  `withResponsive()` from `@fluxgantt/core/responsive` to narrow the column on a small
   *  viewport; a non-finite or negative value falls back to the default rather than painting
   *  `NaN` geometry into the DOM. */
  readonly labelColumnWidth?: number;
  /** `aria-label` for the root `<svg>`. Default `'Gantt chart'`. */
  readonly ariaLabel?: string;
  /** Host-supplied accessible-name builders (spec §6.3 i18n scaffold). Omitted → the built-in
   *  English sentences. Only `taskLabel` is consulted by this renderer today. */
  readonly messages?: GanttMessages;
  /** Render the `.fg-task__link-handle` connector handles (+ their hover-reveal `<style>`).
   *  Default `true`. The facade sets this to `false` for a `readOnly` Gantt so a
   *  non-editable chart shows no interactive link affordance. */
  readonly showLinkHandles?: boolean;
  /** Paint consumers, called in array order. Pass the array at construction so hooks see the FIRST
   *  paint; it is kept by reference and read live (`SvgRendererHandle.paintHooks` is this array, or a
   *  fresh one when omitted). See `PaintHook` for the contract. Set by the facade from the mixins. */
  readonly paintHooks?: PaintHook[] | undefined;
}

/**
 * What a paint hook receives after the renderer finished a paint (see `SvgRendererHandle.paintHooks`).
 *
 * @beta
 */
export interface PaintEvent {
  /** The chart svg. */
  readonly svg: SVGSVGElement;
  /** Pinned date-axis replica (full render only). */
  readonly overlay?: SVGSVGElement;
  /** Pinned label column replica (full render only). */
  readonly column?: SVGSVGElement;
  /** Pinned top-left box (full render only). An `<svg>` like the other pinned layers. */
  readonly corner?: SVGSVGElement;
  /** Row patch only: the row groups the patch just rebuilt (possibly none). Absent after a full render. */
  readonly rows?: readonly SVGElement[];
}

/**
 * A paint consumer.
 *
 * Contract: hooks run in registration (array) order, then `SvgRendererOptions.paintLast`, so a hook
 * that adds content to a pinned layer is still mirrored by `withRtl`, whatever order the mixins were
 * composed in. Register at COMPOSITION time (push onto `GanttInternal.paints` from the mixin factory,
 * not from `renderer:selected`) and the hook sees the mount paint, with no repaint of its own. The
 * array is copied before each dispatch, so a hook may add or remove hooks without disturbing the pass.
 * A hook that throws is reported with `console.error` and the remaining hooks (including the RTL
 * mirror) and the patch path still run (about +6 B gzip on the hard fixtures); hooks that run host
 * callbacks (grid `value`/`format`) should still catch them and degrade per cell. Synchronous,
 * idempotent and cheap: it runs on every paint.
 *
 * @beta
 */
export type PaintHook = (event: PaintEvent) => void;

/**
 * The handle `createSvgRenderer` returns: update, hit-test and tear down a painted chart.
 *
 * @beta
 */
export interface SvgRendererHandle extends InteractiveRendererHandle {
  /** Root `<svg>` created and appended into `container` by the renderer. */
  readonly svg: SVGSVGElement;
  /** Same node as `svg` — `enableClickSelect`/`enableKeyboardNav` query `.fg-timeline__row`
   *  structure and attach their `keydown` listener here (spec-canvas-renderer-ticket2.md §3.3). */
  readonly interactionRoot: SVGSVGElement;
  /** Consumers called at the end of every paint: after a full repaint (every pinned layer filled from
   *  clones, before focus restoration) with all four roots, and after a row patch with `svg` and the
   *  rebuilt `rows`. Order and registration timing: see `PaintHook`. Prefer passing the array via
   *  `SvgRendererOptions.paintHooks` so hooks see the first paint. Do not rely on it. */
  readonly paintHooks: PaintHook[];
  /** The `div.fg-timeline__layer` wrapper that holds the chart `<svg>` AND the pinned overlays, so a
   *  pointer event on any of them bubbles to one listener target. */
  readonly pointerEventTarget: HTMLElement;
  readonly container: HTMLElement;
  /** Repaint with new input. The optional `options` are merged exactly like `setOptions()` BEFORE
   *  the single repaint, so changing input and options together costs one render instead of two.
   *  Three outcomes: a full render; a no-op (same `input.rev`, same option values, same
   *  selection and focus); or a row patch (same `input.rev` and options, different selection or
   *  focus: only the rows that changed are rebuilt). Anything else, including a missing `rev`, is a
   *  full render. */
  update(input: SvgRendererInput, options?: Partial<SvgRendererOptions>): void;
  /** Change viewMode/density/timeRange/locale/ariaLabel/labelColumnWidth and repaint with the
   *  last input. */
  setOptions(options: Partial<SvgRendererOptions>): void;
  /** The label-column width (px) of the most recent render — the ACTUAL painted offset, which
   *  `labelColumnWidth` may have moved off the `LABEL_COLUMN_WIDTH` default. Consumers doing
   *  painted-space <-> content-space conversion (`render/mixin.ts`'s scroll anchor) must read
   *  this rather than importing the constant. */
  getLabelColumnWidth(): number;
  /** Removes all DOM the renderer created from `container`. `update()`/`setOptions()`
   *  after `destroy()` are a no-op. */
  destroy(): void;
  /**
   * `TimeScale` of the most recent render — used by the interaction layer (drag-move,
   * later drag-resize/drag-create-dep) to convert pixel deltas to dates without
   * re-deriving the range/viewMode/calendar defaults a second time
   * (spec-drag-move.md §0). A new object every time `update()`/`setOptions()` runs; the
   * same object for the duration of one render.
   */
  getTimeScale(): TimeScale;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// The DEFAULT label-column width — `SvgRendererOptions.labelColumnWidth` overrides it per
// instance (spec-responsive-mobile.md: 160px is 41% of a 393px phone viewport). Still exported
// (same pattern as ARROWHEAD_MARKER_ID below) because it remains the default every caller falls
// back to, but it is NO LONGER the authoritative painted offset: read `handle.getLabelColumnWidth()`
// for that. `render/mixin.ts`'s scroll-anchor math does exactly that when converting between the
// renderer's own painted coordinate space (which includes this offset, see the `offsetX`
// assignment below) and `TimeScale.dateToX`/`xToDate`'s "content-only" space (which does not).
/**
 * Default width in px of the task-label column.
 *
 * @deprecated No replacement; will stop being exported from `@fluxgantt/core/render` no earlier than 2 minor releases and 30 days after this release.
 * @beta
 */
export const LABEL_COLUMN_WIDTH = 160;
const HEADER_HEIGHT = 32;
const LABEL_INDENT_PX = 16;
const LABEL_PADDING_PX = 8;
// Shared prefix of every pinned layer's inline style: one grid cell, logical start edge.
const PIN = 'position:sticky;grid-area:1/1;align-self:start;justify-self:start;';

/** Compile-time constant — never derived from task/user data (security §8). Exported so
 *  `interaction/drag-create-dep.ts`'s rubber-band preview can reference the SAME marker id
 *
 * @deprecated No replacement; will stop being exported from `@fluxgantt/core/render` no earlier than 2 minor releases and 30 days after this release.
 * @beta
 *  string instead of a second hardcoded copy (single source of truth). */
export const ARROWHEAD_MARKER_ID = 'fg-dep-arrowhead';

// NOTE on what is deliberately NOT here: the coarse-pointer link-handle radius override
// (`--fg-link-handle-radius: 12px` under `@media (pointer: coarse)`) lives in
// `responsive/mixin.ts`'s injected stylesheet, not in the literal below. Reason is byte budget,
// not taste: every character inside these style literals — comments and indentation included —
// is SHIPPED in `withRender`'s bundle (so the three literals below are minified by hand and their
// rationale lives in `//` comments above them, which cost nothing), and that block measured
// ~480 B gzip against 307 B of headroom (spec-responsive-mobile.md's budget gate, lever (a)).
// Putting it in the opt-in mixin keeps it at +0 B for charts that do not compose `withResponsive()`.
// Static CSS text — NEVER derived from task/user data (security.md: nothing here is
// interpolated; this is a compile-time constant string assigned via .textContent, not
// innerHTML, not a template literal built from any external input). Provides the pure-CSS
// hover-reveal for `.fg-task__link-handle` (spec-drag-create-dependency.md §4.1) — there is no
// base stylesheet file anywhere in `packages/core`, so this is injected as a static inline
// `<style>` child on every full repaint (same "works with zero required host CSS" posture the
// rest of this file already keeps via inline `style.setProperty(...)`).
// Why each rule exists (kept here, NOT in the literal — comments there would ship):
//  - `pointer-events:none` while hidden: an opacity:0 element is STILL hit-testable (unlike
//    display/visibility), so with 'all' the invisible handle sitting on the bar's start/end
//    anchor would shadow drag-resize's edge zone / drag-move and swallow those pointerdowns at
//    priority -10. Only the REVEALED handle (hover / focus-within) is grabbable.
//  - `@media (hover:none)`: no hover concept on touch — reveal (and enable) unconditionally
//    rather than ship a feature that is structurally invisible/undiscoverable there.
// Hidden with `fill-opacity`/`stroke-opacity`, never `opacity` (the live labels below use `fill:none`): an
// `opacity` under 1 gives each element its own compositor effect node, and thousands of those slow EVERY
// frame of a long chart (focus, hover, even a change elsewhere in the page). The labels must be `fill:none`
// (`!important` beats their inline fill): linux Chromium drops subpixel text AA in the pinned column when a
// transparent but still painted label sits under it (`timeline-scrolled-dark-header-pinned`).
const LINK_HANDLE_STYLE_TEXT =
  '.fg-task__link-handle{fill-opacity:0;stroke-opacity:0;pointer-events:none;transition:fill-opacity var(--fg-transition-fast,100ms ease-out),stroke-opacity var(--fg-transition-fast,100ms ease-out)}' +
  '.fg-task:hover .fg-task__link-handle,.fg-task:focus-within .fg-task__link-handle{fill-opacity:1;stroke-opacity:1;pointer-events:all}' +
  '@media (hover:none){.fg-task__link-handle{fill-opacity:1;stroke-opacity:1;pointer-events:all}}' +
  '@media (prefers-reduced-motion:reduce){.fg-task__link-handle{transition:none}}';

// Static CSS text — compile-time constant, never derived from task/user data (security.md).
// Selection is a pure-CSS `outline` (a separate box-model property from SVG `stroke`) —
// deliberately NOT the same property the critical-path indicator uses inline on `.fg-task__bar`
// (`stroke`/`stroke-dasharray`/`stroke-width`, see renderTaskBar), so a task that is both
// critical and selected keeps BOTH signals visible (spec-selection.md §7.3). Always-on,
// unconditional (unlike LINK_HANDLE_STYLE_TEXT, which is gated behind `showLinkHandles`) —
// selection must stay visible even in a `readOnly` chart.
const SELECTION_STYLE_TEXT =
  '.fg-timeline__layer>.fg-timeline .fg-timeline__row-label{fill:none!important}.fg-task--selected .fg-task__bar{outline:var(--fg-task-selected-width,2px) solid var(--fg-task-selected,#4338ca);outline-offset:var(--fg-task-selected-offset,2px)}';

/** Geometry offset (px) between the task bar's own edge and the extra focus-ring `<rect>`'s
 *  edge — matches the `--fg-task-focus-offset` design token's default (spec §5.1). SVG
 *  geometry (x/y/width/height/rx) is plain attributes, not CSS, so unlike the color and
 *  stroke-width of the ring (which stay CSS-custom-property-driven and themeable), the
 *  ring's shape must be computed once in JS at render time — this constant is that single
 *  source of truth, kept in sync with the CSS default by convention (same pattern already
 *  used for LABEL_INDENT_PX/LABEL_PADDING_PX above, which also mirror geometry the CSS layer
 *  cannot itself express). */
const FOCUS_RING_OFFSET_PX = 5;

// Static CSS text — compile-time constant, never derived from task/user data (security.md).
// Keyboard focus indicator (spec-keyboard-nav.md §5.2, corrected mechanism per §12.5).
// IMPLEMENTATION-DETAIL CORRECTION FROM THE SPEC'S ORIGINAL DRAFT: the spec's initial text
// proposed a second CSS `outline` on `.fg-task__bar`, but SVG's `outline` property is a
// single, non-stacking box-model property already claimed by `SELECTION_STYLE_TEXT` above —
// a task that is simultaneously selected AND focused needs BOTH rings visible at once, which
// two `outline` declarations on the same element cannot do (last-wins collision). `box-shadow`
// (the spec's own §12.5 fallback suggestion) was considered but rejected: `box-shadow` does
// not render on inner SVG shape elements (`rect`/`circle`/`path`) in any browser — it only
// applies to elements that establish an actual CSS box (the outer `<svg>`, HTML content, or
// `foreignObject`), not SVG shapes painted via the SVG rendering model. The mechanism actually
// used here — §12.5's OTHER explicitly-offered option — is a second, purpose-built
// `<rect class="fg-task__focus-ring">` sibling (see `renderTaskBar`), always present in the
// DOM (rendered unconditionally, every task, every render) but visually inert by default
// (`stroke: none`); its `stroke` is set ONLY by the `:focus-visible` rule below, targeting the
// ancestor `.fg-timeline__row` (not the ring itself, since SVG has no `:focus-within`-on-self
// concept here) — so ring visibility tracks the browser's native focus-visible heuristic with
// zero extra JS toggling. `:focus-visible` (not bare `:focus`) so focus arriving via pointer
// interaction never spuriously shows the keyboard ring. Always-on, unconditional (matches
// SELECTION_STYLE_TEXT's posture — focus must stay visible even in a `readOnly` chart, since
// Arrow/Space navigation stays active there).
// `.fg-timeline__row:focus-visible{outline:none}`: the row <g> itself is not the visual target,
// so the default UA outline on it is suppressed (the ring is the `.fg-task__focus-ring` rect).
// `.fg-timeline__focus-row` is the row focus frame (spec-focus-visible-offscreen.md): a rect the
// full width of the focused row, also cloned into the pinned column, so focus stays visible when the
// bar is scrolled away or under the column. It is `display:none` inline until the layer's focus listeners
// (`sync`) show it. NOT a `:has()` rule on the layer: that made every style recalc re-scan the whole
// chart (at 2000 rows, most of a grid editor's open and close time), so keep `:has()` out of this file. The default colour
// is #0369a1 (5.9:1 on white); the old #0ea5e9 was 2.8:1. The frame's stroke is clamped to 2px so a wider
// host token cannot spill into the neighbouring rows (the inset is fixed at 1px). Chromium does not
// recolour SVG `stroke` in forced colors, and a dark blue is under 3:1 on some Windows contrast grounds
// (#202020, #2D3236), so both strokes become `Highlight` there, and the pinned column takes the forced Canvas
// ground like the chart.
const FOCUS_STYLE_TEXT =
  '.fg-timeline__row:focus-visible{outline:none}' +
  '.fg-task__focus-ring{stroke:none;pointer-events:none}' +
  '.fg-timeline__row:focus-visible .fg-task__focus-ring{stroke:var(--fg-task-focus,#0369a1);stroke-width:var(--fg-task-focus-width,2px)}' +
  '.fg-timeline__focus-row{pointer-events:none;stroke:var(--fg-task-focus,#0369a1);stroke-width:min(var(--fg-task-focus-width,2px),2px)}' +
  '@media (forced-colors:active){.fg-timeline__row:focus-visible .fg-task__focus-ring,.fg-timeline__focus-row{stroke:Highlight}' +
  '.fg-timeline__sticky-column{background:Canvas!important}}';

/**
 * Creates and mounts an SVG renderer into `container` — appends one
 * `<svg class="fg-timeline">` child (does not accept an existing `<svg>` as `container`).
 *
 * @beta
 */
export function createSvgRenderer(
  container: HTMLElement,
  input: SvgRendererInput,
  options: SvgRendererOptions = {},
): SvgRendererHandle {
  let currentInput = input;
  let currentOptions: SvgRendererOptions = { ...options };
  let destroyed = false;
  const paintHooks = options.paintHooks ?? [];
  const releaseDateLabels = retainDateLabels();
  // Assigned inside render(), which always runs synchronously below before the handle is
  // returned — never read while unassigned (definite-assignment asserted).
  let currentTimeScale!: TimeScale;
  // Same contract as `currentTimeScale`: the label-column width the last render actually
  // painted with, so `getLabelColumnWidth()` never has to re-derive the resolution below.
  let currentLabelColumnWidth = LABEL_COLUMN_WIDTH;
  let seen: readonly RowLayout[] = []; // rows of the last paint that showed the focus id
  // Set as the last step of a full render() and cleared as its first, so a render that threw never
  // leaves a closure over a half-built DOM.
  // Moves the row focus frame (to `id`'s row, default the rendered focus); set by every full render.
let place: ((target?: Element) => void) | undefined;
let patch: ((ids: readonly TaskId[], focus: TaskId | undefined) => void) | undefined;

  // `display:block`: no inline descender gap (kept for the export root). `grid-area:1/1` puts the chart in
  // the layer's single grid cell; `exportSvg` strips it from the clone.
  const svg = el('svg', { class: 'fg-timeline' });
  svg.style.cssText = 'display:block;grid-area:1/1';
  // `role`/`aria-rowcount`/`aria-multiselectable` are set INSIDE render() (spec-keyboard-nav.md
  // §3.2 point 1) — `aria-rowcount` depends on the row count, which isn't known until the
  // first render(), so no static value is set here beyond the role/attribute EXISTING in the
  // DOM once render() runs synchronously below.

  // One wrapper holds the chart and every pinned layer in a single grid cell, so a flex/grid host sees ONE
  // in-flow child (no float, no negative margin) and the sticky containing block is the whole chart.
  // `align-self:start` is load-bearing: without it a fixed-height flex/grid host stretches the wrapper to
  // its own height and sticky stops pinning at the cell's bottom. `max-content`: the wrapper is exactly
  // the chart's width, so blank container space beside a narrow chart is not part of the event target.
  const layer = document.createElement('div');
  // On the HTML layer, not the svg: Chromium makes an SVG element with focus listeners a Tab stop.
  // DOM focus can move without a render (AT cursor, host `.focus()`): the frame follows it. It shows for a row
  // with keyboard focus, or a focused grid cell (`withGrid`); `:focus` is already false during `focusout`, and
  // `keyup` is listened to because a key press makes a pointer-focused row `:focus-visible` with no focus event.
  for (const type of ['focusin', 'focusout', 'keyup']) layer.addEventListener(type, (e) => place?.(e.target as Element));
  layer.className = 'fg-timeline__layer';
  layer.style.cssText = 'display:grid;width:max-content;align-self:start';

  // Pinned layers: aria-hidden presentation replicas, placed AFTER the chart svg so
  // `container.querySelector('svg')` stays the grid. `position:sticky` is compositor-native. Logical
  // placement only (`justify-self:start`, `inset-inline-start`, never a physical `left`). DOM order is
  // z-order (each sticky box is its own stacking context): chart < column < header < corner.
  const BAND_BG = 'var(--fg-bg-subtle, #f3f4f6)';
  const pin = (name: string, css: string): SVGSVGElement => {
    const e = el('svg', { class: `fg-timeline__sticky-${name}`, 'aria-hidden': 'true' });
    e.style.cssText = PIN + css;
    return e;
  };
  // Label column: CLONES of every row label and toggle (the real ones stay in their gridcells for AT and
  // export, hidden live by `SELECTION_STYLE_TEXT`). No `viewBox`, so a clone keeps its original's
  // coordinates. The ground must be opaque or the scrolled chart shows through; the library paints no
  // ground, so it borrows the host's `--fg-bg` token (white without one).
  const column = pin('column', 'inset-inline-start:0;background:var(--fg-bg,#fff)');
  // Date axis replica. -1px top: Firefox does not pixel-snap a sticky box, so at a fractional container y
  // the opaque fill starts mid-pixel; the shadow adds an opaque row above (clipped at rest).
  const overlay = pin(
    'header',
    `top:0;clip-path:inset(-1px 0 0);background:${BAND_BG};box-shadow:0 -1px 0 ${BAND_BG}`,
  );
  // Top-left corner, pinned on BOTH axes: its LOGICAL border carries the label divider across the band.
  const corner = pin(
    'corner',
    `top:0;inset-inline-start:0;box-sizing:border-box;background:${BAND_BG};border-inline-end:1px solid var(--fg-border,#e5e7eb)`,
  );
  layer.append(svg, column, overlay, corner);
  container.append(layer);
  // Keeps natively focus-scrolled rows out from under the band; restored on destroy().
  const priorScrollPaddingTop = container.style.scrollPaddingTop;
  container.style.scrollPaddingTop = `${HEADER_HEIGHT}px`;

  render();

  return {
    svg,
    interactionRoot: svg,
    paintHooks,
    pointerEventTarget: layer,
    container,
    update(nextInput: SvgRendererInput, nextOptions?: Partial<SvgRendererOptions>): void {
      if (destroyed) return;
      // Same data token and every passed option equal by value (any doubt means a full render).
      let same = nextInput.rev !== undefined && nextInput.rev === currentInput.rev;
      for (const k in nextOptions)
        same &&=
          nextOptions[k as keyof SvgRendererOptions] ===
          currentOptions[k as keyof SvgRendererOptions];
      currentOptions = { ...currentOptions, ...nextOptions };
      currentInput = nextInput;
      if (same && patch) patch(nextInput.selectedTaskIds ?? [], nextInput.focusedTaskId);
      else render();
    },
    setOptions(nextOptions: Partial<SvgRendererOptions>): void {
      if (destroyed) return;
      currentOptions = { ...currentOptions, ...nextOptions };
      render();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      releaseDateLabels();
      layer.remove();
      container.style.scrollPaddingTop = priorScrollPaddingTop;
    },
    getLabelColumnWidth(): number {
      // No `destroyed` guard, matching `getTimeScale()` below — pure data from the last render.
      return currentLabelColumnWidth;
    },
    getTimeScale(): TimeScale {
      // No `destroyed` guard needed — returns the last render's TimeScale (harmless, pure
      // data) even after destroy(), same non-throwing spirit as the rest of this handle.
      return currentTimeScale;
    },
  };

  function paint(e: PaintEvent): void {
    for (const h of [...paintHooks]) {
      try {
        h(e);
      } catch (x) {
        console.error(x);
      }
    }
  }

  function render(): void {
    patch = place = undefined;
    // Captured BEFORE the repaint destroys the row elements: the gate that stops a programmatic
    // mutation (e.g. `gantt.addTask()` while the Gantt is not focused) from stealing focus.
    const hadFocusInside = svg.contains(document.activeElement);

    const calendar = currentInput.calendar ?? DEFAULT_CALENDAR;
    const viewMode = currentOptions.viewMode ?? 'week';
    const density = currentOptions.density ?? 'default';
    const locale = currentOptions.locale ?? 'en';
    const messages = currentOptions.messages;
    // `String()` because `??` only guards null/undefined: a loosely-typed JS host can hand us a
    // number or an object here, and a bare `.slice` would throw mid-render. Same coercion the
    // custom `messages.taskLabel` return value gets in `renderer-base.ts`.
    const ariaLabel = String(currentOptions.ariaLabel ?? 'Gantt chart').slice(0, 200); // security.md: cap the length of a string folded into an attribute

    const optionRange = currentOptions.timeRange;
    const range = optionRange
      ? {
          start: normalizeDate(optionRange.start, calendar.timezone),
          end: normalizeDate(optionRange.end, calendar.timezone),
        }
      : deriveTimeRange(currentInput.tasks, viewMode, calendar);

    const timeScale = createTimeScale(range, viewMode, calendar);
    currentTimeScale = timeScale;
    const rowHeight = ROW_HEIGHT[density];
    const rows = layoutRows(currentInput.tasks, density, currentInput.collapsedIds);

    const barByTaskId = new Map<TaskId, TaskBarLayout>();
    let clampedCount = 0;
    for (const row of rows) {
      const bar = layoutTaskBar(row.task, timeScale, row, rowHeight, currentInput.rollup);
      barByTaskId.set(row.task.id, bar);
      if (
        row.task.type !== 'milestone' &&
        timeScale.dateToX(row.task.end) < timeScale.dateToX(row.task.start)
      ) {
        clampedCount++;
      }
    }
    if (clampedCount > 0) {
      // Single summary warning per render (spec §11 Q5) — not silent, but not a
      // per-task flood either.
      console.warn(`@fluxgantt/core: ${clampedCount} task(s) have end before start.`);
    }

    // "Today" is read from the real clock only here, at the DOM boundary — never inside
    // a pure `renderer-base.ts` function (spec §6).
    const now = getTemporal().Now.zonedDateTimeISO(calendar.timezone);
    const gridColumns = computeGridColumns(timeScale, viewMode, calendar, locale, now);
    const criticalIds = new Set(currentInput.criticalPath?.criticalTaskIds ?? []);
    let selectedIds = new Set(currentInput.selectedTaskIds ?? []);

    // Host/mixin-supplied widths are untrusted numeric input (security.md: validate, don't
    // propagate) — a `NaN`, Infinity or negative value would paint `NaN` into every `x`
    // attribute and silently blank the chart, so it degrades to the default instead.
    const requestedLabelWidth = currentOptions.labelColumnWidth;
    const offsetX =
      requestedLabelWidth !== undefined &&
      Number.isFinite(requestedLabelWidth) &&
      requestedLabelWidth >= 0
        ? requestedLabelWidth
        : LABEL_COLUMN_WIDTH;
    currentLabelColumnWidth = offsetX;
    const offsetY = HEADER_HEIGHT;
    const bodyHeight = rows.length > 0 ? rows[rows.length - 1]!.y + rowHeight : rowHeight;
    const totalWidth = offsetX + timeScale.totalWidth;
    const totalHeight = offsetY + bodyHeight;

    // Full repaint — no diff in v1 (spec §5.5 / handle doc).
    svg.replaceChildren();

    // ARIA grid structure (spec-keyboard-nav.md §3.2 point 1) — replaces the old placeholder
    // `role="img"`. `aria-multiselectable` is always "true": Core's selection model always
    // supports multi-select (Ctrl/Shift-click, Shift+Arrow), not gated by any config flag.
    //
    // `treegrid` vs `grid` (spec-collapse-expand.md §6.4): the root role follows whether the layout
    // contains an expandable row, because `aria-expanded` is only valid on a row under `treegrid`
    // (axe `aria-conditional-attr`). A flat project emits no `aria-expanded` and stays a `grid`.
    // Both roles take `aria-rowcount`/`aria-multiselectable` identically.
    const isTree = isTreeLayout(rows);
    setAttrs(svg, {
      width: totalWidth,
      height: totalHeight,
      viewBox: `0 0 ${totalWidth} ${totalHeight}`,
      'aria-label': ariaLabel,
      role: isTree ? 'treegrid' : 'grid',
      'aria-rowcount': rows.length,
      'aria-multiselectable': 'true',
    });

    const showLinkHandles = currentOptions.showLinkHandles ?? true;
    // The first row when unset (spec §4.5 point 3): the grid is always exactly one native Tab stop,
    // also after the focused row was collapsed away or removed (`rovingIndex`).
    const roving = (id: TaskId | undefined) => {
      const found = rows[rovingIndex(rows, currentInput.tasks, id, seen)]?.task.id;
      if (!id || found === id) seen = rows;
      return found;
    };
    let focusedTaskId = roving(currentInput.focusedTaskId);

    const defs = el('defs', {});
    defs.append(
      el('marker', {
        id: ARROWHEAD_MARKER_ID,
        viewBox: '0 0 8 8',
        refX: 7,
        refY: 4,
        markerWidth: 6,
        markerHeight: 6,
        orient: 'auto-start-reverse',
      }),
    );
    defs.firstElementChild!.append(
      el('path', { d: 'M 0 0 L 8 4 L 0 8 z' }, { fill: 'var(--fg-dep-line, #64748b)' }),
    );
    const grid = el('g', { class: 'fg-timeline__grid' });
    for (const col of gridColumns) {
      const x = col.x + offsetX;
      if (col.isToday || col.isHoliday || col.isWeekend) {
        grid.append(
          el(
            'rect',
            { class: 'fg-timeline__grid-cell', x, y: 0, width: col.width, height: totalHeight },
            {
              fill: col.isToday
                ? 'var(--fg-grid-today, #fef3c7)'
                : col.isHoliday
                  ? 'var(--fg-grid-holiday, #fee2e2)'
                  : 'var(--fg-grid-weekend, #f9fafb)',
            },
          ),
        );
      }
      grid.append(
        el(
          'line',
          { class: 'fg-timeline__grid-line', x1: x, x2: x, y1: 0, y2: totalHeight },
          { stroke: 'var(--fg-grid-line, #e5e7eb)' },
        ),
      );
    }
    svg.append(
      defs,
      Object.assign(el('style', {}), {
        textContent:
          SELECTION_STYLE_TEXT + FOCUS_STYLE_TEXT + (showLinkHandles ? LINK_HANDLE_STYLE_TEXT : ''),
      }),
      grid,
    );
    // Date axis. Inline style (not presentation attributes): a host `text { font-size }` rule beats an
    // attribute but never an inline style, and `exportSvg` clones keep it. Family is pinned too
    // (unlike row labels, which inherit the host font) because the label-fit estimator is only
    // conservative for system-ui metrics. Labels are Temporal/Intl-formatted, never user input.
    const header = el('g', { class: 'fg-timeline__header' });
    header.append(
      el(
        'rect',
        { x: offsetX, y: 0, width: timeScale.totalWidth, height: HEADER_HEIGHT },
        { fill: 'var(--fg-bg-subtle, #f3f4f6)' },
      ),
    );
    const tiers = computeHeaderTiers(timeScale, viewMode, locale, gridColumns);
    [tiers.upper, tiers.lower].forEach((tier, tierIndex) => {
      for (const l of tier) {
        const text = el(
          'text',
          { class: 'fg-timeline__header-label', x: offsetX + l.x, y: tierIndex ? 24 : 8 },
          {
            font: `${HEADER_FONT_PX}px system-ui, sans-serif`,
            'text-anchor': tierIndex ? 'middle' : 'start',
            'dominant-baseline': 'middle',
            fill: 'var(--fg-fg-muted, #6b6b73)',
          },
        );
        text.append(l.text);
        header.append(text);
      }
    });
    header.append(
      el(
        'line',
        {
          x1: offsetX,
          x2: offsetX + timeScale.totalWidth,
          y1: HEADER_HEIGHT - 0.5,
          y2: HEADER_HEIGHT - 0.5,
        },
        { stroke: 'var(--fg-border-strong, #d4d4d8)' },
      ),
    );
    svg.append(header);
    // Dependency arrows. An unknown type (untrusted data) or a dangling endpoint is skipped, same
    // resilience posture as `layoutTaskBar`; skipping also keeps `dep.type` out of the class token
    // unless it is one of the four known values.
    const depsGroup = el('g', { class: 'fg-timeline__dependencies' });
    for (const dep of currentInput.dependencies) {
      const fromBar = barByTaskId.get(dep.from);
      const toBar = barByTaskId.get(dep.to);
      if (!isKnownDependencyType(dep.type) || !fromBar || !toBar) continue;
      depsGroup.append(
        el(
          'path',
          {
            class: `fg-dependency fg-dependency--${dep.type.toLowerCase()}`,
            d: layoutDependencyPath(dep, fromBar, toBar, rowHeight)
              .points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x + offsetX} ${p.y + offsetY}`)
              .join(' '),
            'marker-end': `url(#${ARROWHEAD_MARKER_ID})`,
          },
          { fill: 'none', stroke: 'var(--fg-dep-line, #64748b)' },
        ),
      );
    }
    svg.append(depsGroup);
    // One row `<g role=row>` (+ its gridcell, toggle, label and bar). A closure over this render's
    // locals so the row builder takes no parameter list.
    const makeRow = (row: RowLayout): SVGGElement => {
      const { task } = row;
      const bar = barByTaskId.get(task.id)!;
      const isSelected = selectedIds.has(task.id);
      const isCritical = criticalIds.has(task.id);
      const rolled = currentInput.rollup?.get(task.id);

      // ARIA grid row (spec-keyboard-nav.md §3.2 point 2): `role="row"`, 1-based
      // `aria-rowindex` (distinct from the existing 0-based `data-row-index`, an internal
      // implementation detail), `data-task-id` (promoted up from the nested `.fg-task` `<g>`
      // — see §3.3), `aria-selected`, and roving `tabindex` (exactly one row is `0`, the rest
      // `-1`).
      const rowGroup = el('g', {
        class: 'fg-timeline__row',
        role: 'row',
        'data-row-index': row.rowIndex,
        'data-task-id': task.id,
        'aria-rowindex': row.rowIndex + 1,
        'aria-selected': String(isSelected),
        tabindex: task.id === focusedTaskId ? '0' : '-1',
        // Omitted entirely on a leaf row, per WAI-ARIA (a non-expandable node must not carry
        // `aria-expanded="false"`). `aria-level` goes on EVERY row of a `treegrid` (leaves
        // included: a leaf still has a real depth) and on none of a plain `grid`, where axe's
        // `invalidTableRowAttrs` would flag it (same gating as `aria-expanded`).
        ...(row.hasChildren ? { 'aria-expanded': !row.isCollapsed } : {}),
        ...(isTree ? { 'aria-level': row.depth + 1 } : {}),
      });
      // Single-column v1 (spec §3.2 point 3): exactly one `role="gridcell"` wrapper per row,
      // a pure ARIA/structural `<g>` with no `transform` of its own — zero rendering diff
      // versus the pre-keyboard-nav DOM shape.
      const cell = el('g', { class: 'fg-timeline__row-cell', role: 'gridcell' });

      const cy = offsetY + row.y + rowHeight / 2;
      // Collapse/expand glyph (spec-collapse-expand.md §6): a right-pointing triangle, rotated to point
      // down when expanded. `aria-hidden`: the row already carries `aria-expanded`. No task-derived text.
      if (row.hasChildren) {
        const half = TOGGLE_GLYPH_SIZE_PX / 2;
        const cx = LABEL_PADDING_PX + row.depth * LABEL_INDENT_PX + half;
        cell.append(
          el(
            'path',
            {
              class: 'fg-timeline__row-toggle',
              d: `M ${cx - half} ${cy - half} L ${cx + half} ${cy} L ${cx - half} ${cy + half} Z`,
              'aria-hidden': 'true',
              ...(row.isCollapsed ? {} : { transform: `rotate(90 ${cx} ${cy})` }),
            },
            { fill: 'var(--fg-fg-muted, #6b6b73)' },
          ),
        );
      }

      // SECURITY: `task.name` is untrusted host-app data — written as a string through
      // `append()`, which makes a Text node and never parses markup (security.md §1, spec §8).
      const label = el(
        'text',
        {
          class: 'fg-timeline__row-label',
          x: LABEL_PADDING_PX + row.depth * LABEL_INDENT_PX + TOGGLE_GLYPH_GUTTER_PX,
          y: cy,
        },
        { 'dominant-baseline': 'middle', fill: 'var(--fg-fg, #18181b)' },
      );
      label.append(String(task.name)); // String(): a non-string name must never insert a live node
      cell.append(label);

      // Whitelist `task.type` before folding it into a class token (review N3): fall back to
      // the `task` modifier for any value that isn't a known TaskKind, so untrusted data can't
      // inject an arbitrary extra class (CSS-token spoofing).
      const kind = isKnownTaskKind(task.type) ? task.type : 'task';
      // `data-rolled-up` marks a bar whose geometry came from `computeRollup` (spec-summary-rollup.md
      // Ticket B2): the ONLY channel by which the interaction layer learns that, and it makes
      // drag-move/drag-resize decline such a bar (a rolled-up span is derived on read, so there is
      // no authored value under the cursor). Gated like `layoutTaskBar`'s rollup branch: a
      // milestone is drawn at its authored `start`, so it is NOT rolled up and stays draggable.
      // `task.id` is a branded TaskId (developer-controlled), safe as an attribute value.
      const wrapper = el('g', {
        class: `fg-task fg-task--${kind}${isCritical ? ' fg-task--critical' : ''}${isSelected ? ' fg-task--selected' : ''}`,
        'data-task-id': task.id,
        ...(rolled && task.type !== 'milestone' ? { 'data-rolled-up': 'true' } : {}),
        'aria-label': buildTaskAriaLabel(
          task,
          isCritical,
          isSelected,
          calendar,
          locale,
          rolled,
          messages,
        ),
      });

      const x = bar.x + offsetX;
      const y = bar.y + offsetY;
      const isMilestone = task.type === 'milestone';
      // SECURITY: only a whitelist-validated color (or the hardcoded fallback token) ever
      // reaches `style.setProperty` — never the raw `task.color` string (security.md, spec §8).
      const fill =
        validateTaskColor(task.color) ??
        (isMilestone ? 'var(--fg-task-milestone, #f59e0b)' : 'var(--fg-task-default, #6366f1)');
      wrapper.append(
        el(
          'rect',
          {
            class: 'fg-task__bar',
            x,
            y,
            width: bar.width,
            height: bar.height,
            ...(isMilestone
              ? { transform: `rotate(45 ${x + bar.width / 2} ${y + bar.height / 2})` }
              : { rx: 3 }),
          },
          {
            fill,
            // A11y (spec §7): critical path is distinguished WITHOUT relying on color alone —
            // dashed stroke, set via CSSOM property (never a string-interpolated style attribute).
            ...(isCritical
              ? {
                  stroke: 'var(--fg-task-critical, #ef4444)',
                  'stroke-dasharray': 'var(--fg-task-critical-dash, 4 2)',
                  'stroke-width': 'var(--fg-task-critical-stroke-width, 2px)',
                }
              : {}),
          },
        ),
      );

      // Completed portion (`.fg-task__progress`), painted over the bar; appended after the bar and
      // before the focus ring and link handles because SVG paints in document order. The fill is an
      // inline CSSOM property, NOT a CSS rule: `exportSvg()` strips every `<style>` and bakes only
      // inline values. NOT `fg-task__bar`: `interaction/drag-resize.ts` resolves the bar by that
      // exact selector.
      const progressWidth = progressFillWidth(task, bar, rolled);
      if (progressWidth > 0) {
        wrapper.append(
          el(
            'rect',
            { class: 'fg-task__progress', x, y, width: progressWidth, height: bar.height, rx: 3 },
            { fill: 'var(--fg-task-completed, #10b981)' },
          ),
        );
      }

      // Keyboard-focus ring (spec-keyboard-nav.md §5.2, see `FOCUS_STYLE_TEXT`): a purpose-built
      // `<rect>` sibling of the bar, offset outward by `FOCUS_RING_OFFSET_PX`, present on every task
      // but inert (`stroke: none`) unless `.fg-timeline__row:focus-visible` matches. Axis-aligned
      // even for a rotated milestone. `fill` is inline because an SVG rect defaults to BLACK and
      // `exportSvg()` strips the `<style>` that would otherwise supply `fill:none`.
      wrapper.append(
        el(
          'rect',
          {
            class: 'fg-task__focus-ring',
            x: x - FOCUS_RING_OFFSET_PX,
            y: y - FOCUS_RING_OFFSET_PX,
            width: bar.width + FOCUS_RING_OFFSET_PX * 2,
            height: bar.height + FOCUS_RING_OFFSET_PX * 2,
            rx: 3,
            'aria-hidden': 'true',
          },
          { fill: 'none' },
        ),
      );

      // Connector handles for drag-create-dependency (spec-drag-create-dependency.md §4.1), at the exact
      // anchor a resulting FS/SS/FF/SF arrow would attach. Hidden by default, revealed on `.fg-task:hover`
      // by the injected `<style>`. `aria-hidden`: no keyboard-reachable equivalent exists yet.
      if (showLinkHandles) {
        for (const edge of ['start', 'end'] as const) {
          const anchor = anchorOf(bar, edge);
          wrapper.append(
            el(
              'circle',
              {
                class: 'fg-task__link-handle',
                'data-handle-end': edge,
                cx: anchor.x + offsetX,
                cy: anchor.y + offsetY,
                'aria-hidden': 'true',
              },
              {
                r: 'var(--fg-link-handle-radius, 4px)',
                fill: 'var(--fg-link-handle-fill, #ffffff)',
                stroke: 'var(--fg-link-handle-stroke, #6366f1)',
                'stroke-width': 'var(--fg-link-handle-stroke-width, 1.5px)',
              },
            ),
          );
        }
      }
      cell.append(wrapper);
      rowGroup.append(cell);
      return rowGroup;
    };
    const rowsGroup = el('g', { class: 'fg-timeline__rows' });
    for (const row of rows) rowsGroup.append(makeRow(row));
    svg.append(rowsGroup);
    // Row focus frame: inset 1px in the focused row's band. An absent/stale id resolves to row 0 but
    // then no row is `:focus-visible`, so it stays inert. `aria-hidden` for the same reason as the today line.
    const fy = (id = focusedTaskId) => offsetY + (rows.find((r) => r.task.id === id)?.y ?? 0) + 1;
    const frame = (width: number) =>
      el(
        'rect',
        { class: 'fg-timeline__focus-row', 'aria-hidden': 'true', x: 1, y: fy(), width, height: rowHeight - 2 },
        { fill: 'none', display: 'none' },
      );
    svg.append(frame(totalWidth - 2));
    // Today marker (spec §9.1). Appended after the rows so it crosses OVER bars and
    // dependency arrows — document order is z-order — but before the label divider, which must
    // stay the topmost thing along the label column's own edge.
    const todayX = todayLineX(timeScale, now);
    // Decoration: `aria-hidden`, because the root is a grid whose children must be row-structured
    // (axe `aria-required-children`). `stroke` is an inline CSSOM property, NOT a CSS rule, so
    // `exportSvg()` (which strips every `<style>`) keeps it.
    const todayLine =
      todayX === null
        ? null
        : el(
            'line',
            {
              class: 'fg-timeline__today-line',
              'aria-hidden': 'true',
              x1: todayX + offsetX,
              x2: todayX + offsetX,
              y1: 0,
              y2: totalHeight,
            },
            { stroke: 'var(--fg-task-critical, #ef4444)', 'stroke-width': '2' },
          );
    if (todayLine) svg.append(todayLine);
    const divider = el(
      'line',
      {
        class: 'fg-timeline__label-divider',
        x1: offsetX - 0.5,
        x2: offsetX - 0.5,
        y1: 0,
        y2: totalHeight,
      },
      { stroke: 'var(--fg-border, #e5e7eb)' },
    );
    svg.append(divider);
    // Pinned layers. The band replicates what crosses the header in the chart (the today rule, which
    // `overflow` trims to the band); the column replicates the divider and every label/toggle, tagged
    // with their row's dataset so a click on a clone resolves exactly like one on the original. The row
    // patch does not touch either (asserted by the outerHTML tests in svg-row-patch.test.ts).
    setAttrs(overlay, { width: totalWidth, height: HEADER_HEIGHT });
    setAttrs(corner, { width: offsetX, height: HEADER_HEIGHT });
    setAttrs(column, { width: offsetX, height: totalHeight });
    overlay.replaceChildren(header.cloneNode(true));
    if (todayLine) overlay.append(todayLine.cloneNode(true));
    column.replaceChildren(
      ...[
        divider,
        ...svg.querySelectorAll<SVGElement>('.fg-timeline__row-toggle,.fg-timeline__row-label'),
      ].map((n) => {
        const c = n.cloneNode(true) as SVGElement;
        Object.assign(c.dataset, n.closest<SVGElement>('[data-row-index]')?.dataset);
        return c;
      }),
      // Own element, not a clone of the chart's: only as wide as the column (clipped at the divider, so
      // open on that side) instead of a `totalWidth` rect overflowing a 160 px svg.
      frame(offsetX + 1),
    );
    paint({ svg, overlay, column, corner });

    // Guarded: an identical setAttribute still queues a MutationObserver record.
    place = (target) => {
      // No target (the row patch) or a target outside every row: the roving row's band.
      const y = String(fy(target?.closest<SVGElement>('[data-task-id]')?.dataset.taskId as TaskId | undefined));
      layer.querySelectorAll<SVGElement>('.fg-timeline__focus-row').forEach((m) => {
        if (m.getAttribute('y') !== y) m.setAttribute('y', y);
        if (target) m.style.display = target.matches('[role=row]:focus-visible,[role=gridcell]:focus') ? '' : 'none';
      });
    };
    // Focus restoration (spec §4.5 point 4), after every element is appended: the roving tab stop IS the
    // focused row, so it is found by its `tabindex` (none without rows). Only ever
    // restored, never grabbed. `preventScroll`: a native focus() on a row scrolls the container itself
    // (Firefox resets BOTH offsets to 0, Chromium scrolls vertically when the row is off screen, WebKit
    // does not); the keyboard path reveals the row explicitly (keyboard-nav `revealFocusedRow`).
    if (hadFocusInside)
      svg.querySelector<SVGElement>('[tabindex="0"]')?.focus({ preventScroll: true });

    patch = (ids, focus) => {
      const had = svg.contains(document.activeElement);
      selectedIds = new Set(ids);
      focusedTaskId = roving(focus);
      // Rebuild exactly the rows whose painted selection/focus state differs from the new one. An id
      // with no row (hidden under a collapsed ancestor, stale) never matches, as in a full render.
      const rebuilt: SVGElement[] = [];
      rows.forEach((row, i) => {
        const old = rowsGroup.children[i] as SVGElement;
        const { id } = row.task;
        if (
          `${old.getAttribute('aria-selected')}${old.tabIndex}` !==
          `${selectedIds.has(id)}${id === focusedTaskId ? 0 : -1}`
        ) {
          old.replaceWith(makeRow(row));
          rebuilt.push(rowsGroup.children[i] as SVGElement);
        }
      });
      place!();
      paint({ svg, rows: rebuilt });
      if (had) svg.querySelector<SVGElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    };
  }
}

// --- DOM builders (drawing only — no layout math) ------------------------------------

function setAttrs<E extends Element>(e: E, attrs: Record<string, string | number | boolean>): E {
  // `setAttribute` stringifies a number itself, so the cast only silences the DOM typing.
  for (const k in attrs) e.setAttribute(k, attrs[k] as string);
  return e;
}

/** Creates an SVG element with `attrs` set in insertion order (so serialized attribute order is
 *  stable) and inline `style` properties. Values are only ever numbers, constants or the
 *  already-validated task fields the callers passed before this helper existed. */
function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean>,
  style?: Record<string, string>,
): SVGElementTagNameMap[K] {
  const e = setAttrs(document.createElementNS(SVG_NS, tag), attrs);
  for (const k in style) e.style.setProperty(k, style[k]!);
  return e;
}
