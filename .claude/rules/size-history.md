# Bundle-size history

Moved out of CLAUDE.md golden rule 5 when the budget policy was re-based (see the rule for the
current policy, limits and the exemption rule). This file is the long narrative: what each
size-reduction pass did, what the measurements were at the time, and what the levers taught. The
byte figures below are historical and were measured against the master of the day; run
`pnpm size` for current numbers.

## Lessons that still apply

- **Template-literal CSS is shipped bytes, comments included.** Every character inside a CSS
  template literal (indentation, `/* ... */`) lands in the bundle. Keep injected CSS hand-minified
  on one line with the rationale in `//` comments above it (a unit test fails on a `/*` in the
  injected `<style>` text), or put it in the opt-in mixin that needs it (`withResponsive()`'s own
  stylesheet is the model).
- **Class prototype methods never tree-shake**, which is why the facade is a base class plus
  opt-in mixins on subpath exports.
- **Long property names that cross module boundaries are the biggest single lever** (about -230 B
  on the kitchen sink): a minifier cannot rename a property, and gzip charges a name's full length
  at its first occurrence plus ~3 B per reference. Internal-only surfaces were renamed tersely;
  public names were not.
- **gzip makes repeated text almost free**, so only de-duplicating DIFFERENT-looking code or
  removing unique tokens pays. Measured as noise or a loss and dropped: a `line()` builder for the
  SVG rules (+15 and +30 B), a `renderRows` closure, an `el()` `cssText`, hoisting repeated lambdas,
  a merged forward/backward `walkWorkingHours` (+26 B), a collapsed `selection.ts` click branch
  (+27 B although raw bytes fell 125 B), helper extraction in Canvas drag. What won: one `applyOp`
  for undo and redo, one `indexGraph` for CPM and cascade, drag chrome owned by the coordinator,
  shared hit-test helpers, import `optional()` / `arrayWithin()` helpers, trimming diagnostic
  message tails nothing asserts on.
- **Measurement noise is about +-20 B per change** (gzip re-bins); judge sub-25 B levers on the
  cumulative number.
- **Measure ESM output.** The fixtures used to be IIFE-bundled, and esbuild prepends CJS-interop
  helpers to any bundle with an external dynamic `import()` (dead code in a consumer's ESM
  bundler): ~740 raw bytes, 5-322 B gzip. `fixtureConfig()` sets `format: 'esm'`. size-limit
  subtracts a fixed 32 B "empty project" calibration (an empty IIFE's gzip) while an empty ESM
  output gzips to ~20 B, so ESM figures read ~12 B low. Negligible, but real.
- **size-limit needs Node >= 22.19** (its own `engines.node`, enforced by the root `engines.node`;
  `.nvmrc` pins an exact version and CI reads it). On an older 22.x it dies with an opaque
  `TypeError: i.isFile is not a function`.
- Not done, on purpose: merging `SelectionStore`/`CollapseStore` (changes a public class shape),
  merging the RGB and HSL color regexes (security-critical whitelist, auditability beats ~15 B),
  collapsing `topologicalSort`'s successor map into the callers' (changes cascade `shifts` order).
- Why the policy was re-based: byte-level budgets on every fixture began to block performance fixes
  and steer architecture toward monkey-patching (mixins overriding `destroy` and similar, to avoid
  billing `GanttInternal` bytes to fixtures that never import them). The budget should protect the
  order of magnitude, not each hundred bytes.

## Historical narrative (verbatim from CLAUDE.md before the re-base)

The paragraphs below were written against the old per-fixture limits (9 / 14 / 15 / 19.5 / 24 KiB
etc.). Those limits no longer all gate CI; only three fixtures do now.

**Tree-shakable + bundle budget** — the `Gantt` facade was split into a base class plus three opt-in mixins on their own subpath exports (`@fluxgantt/core/io`, `/render`, `/interaction`) in 2026-09, because class prototype methods can never be tree-shaken: the monolithic facade billed every consumer for IO + render + interaction bytes whether they used them or not. Budgets (gzip, all CI-measured against real fixtures in `packages/core/size-limit/`, enforced via `pnpm size` + `packages/core/.size-limit.json` — see `.claude/work/spec-bundle-size-ci.md`):

   | Fixture | Measured | Budget |
   |---|---|---|
   | `createGantt()` only (hello world) | 7.35 KiB | 9 KiB |
   | `+ withIo` | 12.38 KiB | 14 KiB |
   | `+ withRender` | 14.49 KiB | 15 KiB |
   | `+ withRender + withInteraction` | 19.16 KiB | 19.5 KiB |
   | `+ withRender + withTheme` | 15.16 KiB | 16 KiB |
   | `+ withRender + withInteraction + withResponsive` | 20.58 KiB | 21 KiB |
   | `+ withRender + withViewport` | 15.39 KiB | 16 KiB |
   | `+ withConflicts` (headless) | 9.20 KiB | 10 KiB |
   | `+ withRender + withEditHooks` (not in the kitchen sink) | 15.81 KiB | 16 KiB |
   | `+ withRender + withRtl` (not in the kitchen sink) | 14.93 KiB | 15.5 KiB |
   | kitchen sink (everything = the pre-split facade) | 23.85 KiB | 24 KiB |

   Hello world went 22.3 KiB → 7.41 KiB and the fully-composed instance 34.9 KiB → 23.66 KiB (the old "full core" check measured `dist/index.js` as a plain file, which code-splitting has since hollowed out; the kitchen-sink fixture replaces it). Non-core features are plugins.

   The `withRender + withInteraction` budget was raised 19 → 19.5 KiB once, for the i18n scaffold (`GanttConfig.messages`), after the levers this rule prefers were measured and came up ~67 B short: merging the two renderer-option builders recovered only 13 B, and ~68 B of the cost is the irreducible price of threading host messages through both renderers. Justified as WCAG-adjacent — the strings in question are accessible names. Treat that as the exception it was, not a precedent: the rule is still change the shape, not the budget.

   The 2026-09 responsive/touch pass is what that rule looks like when it is followed. Its first
   measurement blew THREE budgets at once, because the coarse-pointer CSS — and the long comment
   justifying it — sat inside a template literal in `svg-renderer.ts`, and **every character inside
   those CSS template literals is shipped bytes, comments included**. The fix was not a budget
   bump: the block moved into `withResponsive()`'s own injected stylesheet on the new
   `@fluxgantt/core/responsive` subpath, which left all six pre-existing fixtures at **+0 B** and
   put the 783 B where only charts that ask for it pay. Remember the template-literal trap the next
   time a renderer needs a CSS rule.

   The 2026-10 headroom pass is the same rule followed again. After 0.3.0 two fixtures sat at 9-10 B
   of headroom (kitchen sink 24566 / 24576, `with-edit-hooks` 16375 / 16384) and the next small
   feature would have forced a bump. Nothing was raised; bytes were stripped instead (gzip bytes,
   measured one lever at a time, kitchen sink / `with-edit-hooks` / `withRender`):
   (1) the three CSS template literals that stayed in `svg-renderer.ts` after the responsive pass
   still shipped ~700 chars of comments and indentation in every render fixture; they are now
   hand-minified single-line strings with the rationale in `//` comments above them, about
   **380-390 B** off each render fixture (a unit test now fails on a `/*` in the injected `<style>`
   text); (2) five diagnostic strings lost their second sentence (every asserted substring kept;
   two of them later got a short actionable hint back after review), about **140-175 B** off each
   fixture that holds them; (3) the PNG scale/background validation that lived in three places is one
   `resolvePngOptions()`, about **8 B** and only on the kitchen sink / `+ withIo` (kept for the
   dedupe, not the bytes). Net effect of the code levers, before any measurement change:
   24566 → 24030 (546 B of headroom), 16375 → 15866 (518 B), 15026 → 14501 (859 B), with exported
   SVG output byte-identical.
   Then a measurement fix, not a code change: the size-limit fixtures used to be bundled as an IIFE,
   and esbuild prepends its CJS-interop helpers (`__toESM`, a "Dynamic require" shim) to any bundle
   holding an external dynamic `import()` — dead code no consumer's ESM bundler ships. The raw
   difference between the IIFE and ESM outputs is ~740 B (736 B measured on the kitchen sink: ~725 B
   of dead helpers plus the ~10-25 B `"use strict";(()=>{...})()` wrapper), worth 5-322 B gzip
   depending on the fixture (5-6 B on the two without an external `import()`). `fixtureConfig()` now
   sets `format: 'esm'`, so **fixtures measure ESM output**; the bundled modules are unchanged (same
   inputs, same `external` list, identical per-input bytes in esbuild's metafile). One caveat:
   size-limit subtracts a fixed 32 B "empty project" calibration, which is the gzip of an empty IIFE;
   an empty ESM output gzips to ~20 B, so ESM figures read about 12 B lower than the true
   bundle (negligible next to the headroom, but real). Before / after (bytes):
   hello world 7684 → 7679, `+ withIo` 13225 → 12903, `+ withRender` 14501 → 14196,
   `+ withRender + withInteraction` 19157 → 18837, `+ withRender + withTheme` 15031 → 14723 (then → ~14830 with construction-time theme validation + host `--fg-*` override restore, ~+110 B),
   `+ withRender + withInteraction + withResponsive` 19957 → 19639, `+ withRender + withViewport`
   15417 → 15112, `+ withConflicts` 9603 → 9597, `+ withRender + withEditHooks` 15866 → 15549,
   kitchen sink 24030 → 23711. No limit moved. Headroom is now 865 B (kitchen sink) and 835 B
   (`with-edit-hooks`); the tightest fixture is `+ withConflicts` at 643 B. `pnpm --filter
   @fluxgantt/core size:headroom` (a non-fatal CI step) warns on any fixture under 150 B so it does
   not silently erode again. Do not spend the room by raising or lowering a limit; spend it on
   features.

   The export-background change (SVG/PNG exports carry the resolved `--fg-bg`) cost +106 B on the kitchen sink and +111 B on `+ withIo` (24410 -> 24516, 12901 -> 13012) and left the other eight fixtures at +0 B. Headroom was recovered, not the limit raised, by trimming diagnostic message tails in `io/` (PNG scale/size/decode, date length, JSON `schemaVersion`; the CSV unknown-column list was kept), by routing the `fill`/`stroke` bake gate through `isValidBackground` (one color grammar instead of three regexes) and by one shared `assertValidBackground`. The review fixes (host `--fg-bg` typo gate via `CSS.supports`, space-form accepted for explicit backgrounds, Canvas-mode `exportSvg` validating before the throwaway build) are paid for by those levers: kitchen sink ends at 24424 / 24576 (152 B), `+ withIo` at 12914. The Canvas-mode PNG path resolves the ground inside the lazy `export-canvas-png` chunk, which no fixture measures.

   The 2026-10 sticky-header pass (the pinned SVG date axis) came out **net negative** against the
   base it was measured on (master after the export-background change, bytes gzip): `+ withRender`
   14870 → 14795 (-75), `+ withRender + withInteraction` 19524 → 19458 (-66), `+ withRender +
   withViewport` 15793 → 15681 (-112), `+ withRender + withEditHooks` 16227 → 16157 (-70), kitchen sink
   24424 → 24360 (-64); hello world, `+ withIo` and `+ withConflicts` +0. The feature itself costs
   bytes (a sticky `aria-hidden` replica of the header, today rule and label divider cloned per render,
   a `float: inline-start` so it adds no in-flow height, a `clip-path`, a `scroll-padding-top`
   save/restore) but it was paid for by code levers in the same change: one merged
   `applyViewportOptions`, an `el()`/`setAttrs()` builder pair for the SVG constructors, the dead
   reduced-motion focus-ring rule, and the Canvas-parity viewport math (the `bodyTop` branches are
   gone). Headroom therefore went **up**: kitchen sink 152 → 216 B, `with-edit-hooks` 157 → 227 B;
   tightest overall is still `+ withConflicts` at 643 B. (An earlier draft of this paragraph compared
   against the pre-#104/#106 numbers 14196 / 15549 / 23711 and wrongly called the pass a net spend;
   those "before" values predate two other changes that consumed bytes.) Do not read the headroom as
   free: the next renderer feature still has to find its bytes.

   The 2026-10 pinch-zoom pass (`withResponsive()`'s two-finger recognizer) moved ONLY that row:
   20290 -> 20875 B (+585 B, ceiling was +600 B), headroom 629 B; every other fixture is +0 B, and
   it is inside `responsive/mixin.ts` precisely so they stay so. The `gesturestart` iOS fallback
   (+60-80 B) was deliberately not added; it is applied only if the manual iOS check in
   `RELEASING.md` shows page zoom leaking onto the chart.

   The 2026-10 headroom pass 2 ran ahead of four queued features (keyboard focus scroll, Canvas drag,
   the sticky label column, RTL) that together want ~470 B on the kitchen sink, which sat at 190 B of
   headroom. Nothing was raised; bytes were stripped, again with zero behavior change (exported SVG
   byte-identical, zero visual diffs, every test-asserted message substring kept). Gzip bytes, measured
   with `pnpm size`, kitchen sink / `+ withRender + withInteraction` / `+ withRender + withEditHooks`:
   24386 -> 23854 (-532), 19479 -> 19068 (-411), 16177 -> 15994 (-183); hello world 7679 -> 7523 (-156);
   the other fixtures lost 171-235 B, and `+ withResponsive` is 20875 -> 20458 (-417) against master with
   pinch zoom (it was 20290 before pinch). Headroom is now 722 B (kitchen sink), 900 B (`+ withInteraction`)
   and 390 B (`+ withEditHooks`, the tightest; `+ withConflicts` has 814 B). The levers, and what each taught:
   (1) **Long property names that cross module boundaries were the biggest single lever, ~-230 B on the
   kitchen sink.** A minifier cannot rename a property, and gzip charges a name's full length at its first
   occurrence plus ~3 B per reference, so `dependencyStore`, `getMountGeneration` or `expandWithDescendants`
   repeated across the base class and every mixin cost real bytes. The internal `GanttInternal` /
   `MountState` / `InteractionDisposers` members (`tasks`, `deps`, `fold`, `alive`, `mountOf`, ...) and the
   internal pointer-drag recognizer/context/state members (`claim`, `move`, `commit`, `rec`, `grp`, `ts`,
   ...) now have terse names, renamed with the TypeScript language service so every reference moved
   together (-155 B then -76 B on the kitchen sink; the `GanttInternal` half is also -89 B on hello world, the
   pointer-drag half is not in it). Only surfaces that are
   not exported from a package entry were renamed; public option/handle/type member names are untouched.
   (2) **gzip makes repeated text almost free, so only de-duplicating DIFFERENT-looking code or removing
   unique tokens pays.** Four near-identical lever candidates measured as noise or a loss (a `line()` builder
   for the four SVG rules +15 B, a `renderRows` closure +14..+19 B, an `el()` style `cssText` -13..+3 B,
   hoisting the repeated `getTasks`/`getCollapsedIds`/zoom lambdas in `interaction/mixin.ts` +2 B) and were
   dropped, as were a merged forward/backward `walkWorkingHours` (+26 B) and a collapsed `selection.ts` click
   branch (+27 B even though raw bytes fell 125 B). What won: one `applyOp` for undo+redo (-23..-33 B on every
   fixture), one `indexGraph` shared by CPM and cascade (-16..-22 B), the drag chrome (class + cursor) owned
   by the pointer-drag coordinator instead of repeated in three recognizers plus `findGroupTask` and
   `readClientScale` shared by the three hit-tests (-92 B on `+ withInteraction`), the CSV and JSON import
   `optional()` / `arrayWithin()` helpers (-68 B on `+ withIo`), a `setFocus` pair and a hoisted modifier
   check in keyboard-nav (-29 B), one `#replaceCollapsed` (-2..-5 B), and four diagnostic tails nothing
   asserts on (-53 B on hello world). (3) The measurement noise floor is about +-20 B per change (gzip
   re-bins), so any lever under ~25 B is judged on the cumulative number, not alone. (4) Not done, on
   purpose: merging `SelectionStore`/`CollapseStore` (would change the public class shape), merging the RGB
   and HSL color regexes (security-critical whitelist, auditability beats ~15 B), and collapsing
   `topologicalSort`'s successor map into the callers' (changes the cascade `shifts` order).

   The keyboard-focus-scroll fix (ArrowUp/ArrowDown scroll the SVG chart so the focused row stays below
   the pinned header) was the first of those four features to land, measured against pass 2's master:
   kitchen sink 23854 -> 23948 (+94 B, headroom 722 -> 628 B), `+ withRender + withInteraction` 19068 ->
   19157 (+89 B, 811 B left), `+ withResponsive` 20458 -> 20543 (+85 B, 961 B left); the seven fixtures
   without interaction +0 B. About 14 B of it is the live `density` getter (`setDensity()` and
   `withResponsive` change the painted row height after mount, and the reveal scrolls by row geometry).

   The 2026-10 SVG render-perf pass (one repaint per effect run, critical path + rollup memoized by store revision, aria-label date memo, `computeGridColumns` holiday hoist, a per-array holiday-set cache in the compute layer) cost about +55 B on `+ withRender` and +60 B on every fixture holding the compute layer (the holiday cache), measured against master as of #113: hello world 7584, `+ withIo` 12744, `+ withRender` 14755, `+ withRender + withInteraction` 19275, kitchen sink 24069 (507 B of headroom), `+ withConflicts` 9488, `+ withRender + withEditHooks` 16094 (290 B). The render-side additions were partly paid for inside the same change (single `update(input, options?)`, the `cssEscapeAttr` helper replaced by an attribute scan, two warning tails trimmed). A row-level patch path for selection (+100-260 B est.) was deliberately not built.

   Canvas-mode drag (2026-10, rebased onto headroom pass 2 and the SVG render-perf pass) costs the kitchen sink about +45 B (now 24109, 467 B of headroom), `+ withRender + withInteraction` about +40 B (19317), `+ withInteraction + withResponsive` about +55 B (20721) and `+ withEditHooks` about +25 B (16115); the other fixtures moved +0 B. The heavy code (hit-test, recognizers, overlay) sits in the lazy Canvas chunk (~8.5 -> ~11.3 KiB gzip, in no budget). Helper extraction (`badPoint`/`tryCapture`), a window-listener loop and a cached `pointerEventTarget` local each COST bytes under gzip and were not kept.

The 2026-10 sticky-label-column pass (the SVG label column pinned on horizontal scroll, plus the
`div.fg-timeline__layer` wrapper that fixes flex/grid hosts) was paid for by levers, not a limit
(gzip bytes, against master acaf680): `+ withRender` 14902 -> 14865 after levers, kitchen sink
24109 -> 24231, `with-edit-hooks` 16115 -> 16219, hello world / `+ withIo` / `+ withConflicts`
+0 B. Levers that won: the two ARIA/size `setAttrs` calls merged, `renderRowToggle` and
`renderLinkHandle` folded into their one caller, the three `<style>` elements merged into one, the
`DEFAULT_*` single-use constants inlined, `appendChild` -> `append` (gzip likes the repeat), `svg.replaceChildren()` for the clear loop (-16 B, the lever that paid for scoping the hide rule to `.fg-timeline__layer>`), a shared `pin()` builder for the three layers. A shared
`line()` builder was measured and REJECTED (+30 B). Headroom is now kitchen sink 345 B,
`+ withRender` 495 B and `with-edit-hooks` 165 B, the tightest and right at the 150 B warning line:
the next renderer feature has to find its own bytes.

The 2026-11 keyboard-reveal pass (Home/End/PageUp/PageDown row focus plus `g`/`G`, "go to bar", delegated
to `scrollToTask` through an optional `KeyboardNavOptions.onReveal`; ArrowUp/ArrowDown still never
write `scrollLeft`) cost, against master 914489b (gzip bytes): `+ withRender + withInteraction`
19510 -> 19649 (+139, 319 B headroom), `+ withRender + withInteraction + withResponsive` 20951 ->
21086 (+135, 418 B), kitchen sink 24284 -> 24418 (+134, 158 B of headroom, just over the 150 B
warning line); the seven fixtures without interaction (incl. `with-edit-hooks`, 159 B) are +0 B.
Levers: the arrow/Home/End/Page arms share one index-based `handleMove`, which clamps the target
itself (that single `Math.max/min` replaced the per-caller bounds checks, -11 B); `g` returns
`scrollToTask`'s boolean so no extra "is viewport composed" check is needed (the key is only
prevented when something handled it, -6 B). Review follow-ups cost nothing: capital `G` (Caps Lock)
and the `handleMove` delta form are +0 B. Home/End resolving against stale focus (instead of the
arrow clamp path) was measured at +16 B (kitchen sink 24434, 142 B) and NOT kept: it would have
dropped the kitchen sink under the 150 B line, so stale-focus Home/End clamp like the arrows do.
The kitchen sink (158 B) is now the tightest fixture, just ahead of `with-edit-hooks` (159 B): the
next interaction feature has to find its own bytes.

The Canvas pinned-label-column pass (a sticky sibling `canvas.fg-timeline-canvas-labels`, 2026-11) lives entirely in the lazy Canvas chunk (~12.1 -> ~12.8 KiB gzip, in no budget) and moved ONE fixture: `+ withRender + withViewport` 15808 -> 15778 B (-30 B), because `viewport/mixin.ts` no longer branches on the renderer (both pin the label column). The other ten fixtures are +0 B; headroom is unchanged for them (kitchen sink 292 B, `with-edit-hooks` 159 B, the tightest). The `+ withRender + withViewport` table row reads 15.41 KiB while this paragraph says -30 B (15808 -> 15778): both are right, the row was already stale before this pass and is now brought in line with the measured 15778 B. Fixing the Canvas toggle click that also selected the row (`interaction/selection.ts`, a Canvas `hitToggle` returns early) cost the kitchen sink +8 B (24284 -> 24292, headroom 292 -> 284 B), `+ withRender + withInteraction` +7 B, `+ withInteraction + withResponsive` +7 B; `with-edit-hooks` has no selection and is +0 B. Rebased onto the keyboard-reveal pass the fixtures read: kitchen sink 24425 / 24576 (151 B, the tightest, right at the 150 B warning line), `+ withRender + withInteraction` 19648, `+ withInteraction + withResponsive` 21087, `with-edit-hooks` 16225 (159 B). The next kitchen-sink feature has to find its own bytes.

The 2026-11 SVG row-patch pass (selection and focus rebuild only the changed rows, `SvgRendererInput.rev`)
was paid for by levers first, in two commits' worth of order: "commit A" alone, with exported SVG
byte-identical, took the row builder into a closure over `render()`, inlined the single-caller builders
(`createArrowheadMarker`, `renderTodayLine`, `renderLabelDivider`, `renderDependencies`, `renderGrid`,
`renderHeader`) and wrote text with `append(string)` instead of `createTextNode`: `+ withRender`
14880 -> 14765, kitchen sink 24284 -> 24215, `with-edit-hooks` 16225 -> 16135, hello world / `+ withIo` /
`+ withConflicts` +0. The patch then cost +105..+145 B per renderer fixture (kitchen sink 24215 -> 24360,
`with-edit-hooks` 16135 -> 16259), which left `with-edit-hooks` at 125 B, under the 150 B warning line;
two more levers outside the renderer closed it: the `getInternal()` diagnostic lost its long tail (-24 B on
every mixin fixture, `has no internal state` kept) and `MountState.stopFx`/`stopUi` became `fx`/`ui`
(-9 B). Measured before rebasing onto the keyboard-reveal and Canvas-pin passes. After the rebase the kitchen sink sat at 108 B, so diagnostics were trimmed; review then asked for the user-facing ones back ("lower scale" on the PNG size error, the offending `historyLimit` value, the `with* mixins ... same copy` wording of the `getInternal` error), and they were paid for with messages nothing acts on: `duplicate task id ... within import`, the date-string errors, `root must be an object`, the calendar iteration guard's `(1,000,000)`, the unreachable `internal error` prefix of the CPM successor error and the `exportSvg` skip warning. Final post-rebase headroom (gzip bytes): hello world 1690, `+ withIo` 1658, `+ withRender` 523, `+ withRender + withInteraction` 352, kitchen sink 155 (the tightest), `with-edit-hooks` 190, `+ withConflicts` 817. A `keepFocus(run)` wrapper replacing the two focus-restore copies was measured at +17 B and dropped.
Not done, on purpose: renaming `RowLayout` members (exported from `@fluxgantt/core/render`) and removing
`memo.painted` (the Canvas renderer would then paint twice at mount; needs a Canvas-side "same `rev`, same
selection => no-op" first). A modifier-check hoist in `edit-hooks` and a row-state diff set were measured
as noise or a loss and dropped.

Run `pnpm size` from `packages/core` (or `pnpm size` at the root via turbo) to re-measure; the numbers above are its output, converted from its decimal-kB report to KiB. **It needs Node >= 22.19** — that is `size-limit` 14's own declared `engines.node` (`^22.19.0 || ^24.5.0 || >=26.0.0`), and the floor is enforced by the root `engines.node` so a permitted Node cannot be one the repo fails on. Before 14 the practical floor was 22.18, because `size-limit` calls `fs.glob` with `withFileTypes` (added in Node 22.2) and on an older 22.x it dies with an opaque `TypeError: i.isFile is not a function` that looks like a repo misconfiguration but is not. `.nvmrc` pins an exact version for this reason; CI reads it via `node-version-file`.

The 2026-11 first-edit-cost pass (CPM slack read from one shared working-hours table, `workingHoursMeter` in
`compute/working-calendar.ts`; investigation V) is a performance fix and spends hard-gate headroom under the
exemption rule. Cost against the #124 re-base figures (gzip bytes): hello world 7526 -> 7553 (+27),
`+ withRender + withInteraction` 19616 -> 19645 (+29), kitchen sink 24421 -> 24451 (+30); soft fixtures +15..+29
(`+ withConflicts` +60). Remaining hard-gate headroom: 895 B, 2115 B, 2429 B. Clean, behavior-neutral levers
kept: `weekdayCode` as a seven-entry table (-30 B), one shared `workingNsUpTo` clip that `working-hours-fast.ts`
reuses (-43 B on `+ withConflicts`; `maxZdt`/`minZdt` deleted), one `dayAt` for `startOfDay`/`endOfDay`, and no
same-instant early return in `differenceInWorkingHours`. Dropped: trimming the working-calendar iteration-guard
message (-23 B, but "empty workingDays" is the useful hint) and the `successor ${succId}` id in an internal
invariant message. Measured and rejected: a merged duration/lag validator (+14 B), a local `upTo` closure
(+12 B), `new ZonedDateTime(ns, tz)` (+-0 B). The `parseString` date-only fast path and the `dateLabel` cap
512 -> 16384 are +0 B. Effect for one `updateTask` at 2000 tasks / 520-day span / 20 holidays (Chromium CPU):
~8.4 s -> ~0.7 s.

The PR #125 review fixes (meter day keys normalized to the calendar zone and ISO calendar, a clear `RangeError`
outside the table, `-0` kept, the `dateLabel` memo released with the last renderer and capped at 4096) cost
more than the first pass. Final gzip bytes against the #124 re-base: hello world 7526 -> 7645 (+119),
`+ withRender + withInteraction` 19616 -> 19770 (+154), kitchen sink 24421 -> 24565 (+144); soft fixtures
+93..+160 B, `+ withRender + withEditHooks` 16347 (37 B under its 16 KiB reference, so it will warn first).
Spent under the exemption rule as a correctness + performance fix (one `updateTask` at 2000 tasks / 520 days:
~8.4 s -> ~0.7 s CPU).

The 2026-11 keyboard move / resize / link pass (WCAG 2.2 SC 2.5.7: Alt+Arrow, Alt+Shift+Arrow, Alt+Enter, plus a
polite live region created by `withInteraction`) is an accessibility fix and spends hard-gate headroom under the
exemption rule. Cost against master after #127 (gzip bytes): `+ withRender + withInteraction` 19932 -> 20677
(+745, 1083 B left), kitchen sink 24731 -> 25458 (+727, 1422 B left), `+ withInteraction + withResponsive` 21396 ->
22160 (+764, now 656 B over its 21504 B reference); hello world and the other seven fixtures +0.
Levers measured one at a time: a single `say(kind, a, b?)` template in
place of per-kind branches plus two helpers and no `try` around `toLocaleString` (-37 B interaction, -34 B kitchen
sink, kept); creating the live-region element lazily on first announce (+1..+5 B, rejected: it saves no code and a
region that is created and filled in the same tick is announced less reliably); reusing the renderer's `dateLabel`
memo (not applicable: it is date-only and private to `renderer-base.ts`, while the announcement needs times).

Review round 2 of that pass (resize no-op test based on what `resizeTask` would write, painted-span stepping oracle,
a 366-step bound, "cannot move / resize" announcements, ids and a link-failure `reason` in `GanttAnnouncement`, an
alternating no-break space so repeated announcements are re-read) cost +164 B (`+ withRender + withInteraction`,
now 20841, 919 B left), +172 B (kitchen sink 25630, 1250 B left) and +174 B (`+ withResponsive` 22334); other
fixtures +0. Total against master after #127: +909 / +899 / +938. A hidden-anchor "cannot link" announcement was
not built (it would need a third `onLink` outcome across the keyboard-nav boundary); it is documented instead.

The 2026-11 TaskStore index pass (`#kids` parent -> children index, `#pos` insertion counter so `children()` keeps
global insertion order, iterative single-bump `remove`, iterative `#collectWithDescendants`; `mutation-batching` PR 2) is
a performance + stack-safety fix and spends hard-gate headroom under the exemption rule. Cost against master 5b7bed3
(gzip bytes): hello world 7830 -> 8027 (+197, 421 B left), `+ withRender + withInteraction` 20840 -> 21042 (+202,
718 B left), kitchen sink 25629 -> 25823 (+194, 1057 B left); soft fixtures +189..+204. About twice the spec's
+60..+110 B estimate: the sorted `children()` and the cycle-safe iterative `remove` are the cost of preserving
`task:removed` / history op order.

The 2026-11 DependencyStore index pass (`#out` / `#in` pair indices, `#seq` insertion counter so `of()` keeps global
order, iterative Kahn `hasCycle`, bulk `linkAll` used by `#loadDataset` for the constructor and import staging;
`mutation-batching` PR 3) is a performance + security (linear import, no stack overflow) fix and spends hard-gate
headroom under the exemption rule. Cost on top of the TaskStore pass (gzip bytes): hello world 8027 -> 8227 (+200,
221 B left), `+ withRender + withInteraction` 21042 -> 21248 (+206, 512 B left), kitchen sink 25823 -> 26024 (+201,
856 B left); soft fixtures +210..+235. Both store passes against master 5b7bed3: +397 / +408 / +395. One lever
kept: a shared `#reject` for the self-link / duplicate-pair messages and one `#edge` set-or-delete helper for the two
adjacency maps (-19..-24 B together). A constructor-path dependency cap (`MAX_DEPENDENCY_COUNT`) was not added: the
data is host-supplied and the load is linear now, so it is no longer a hang vector.

PR #129 review round (gzip bytes, against the 662860b figures 8227 / 21248 / 26024): hello world 8259 (+32),
`+ withRender + withInteraction` 21284 (+36), kitchen sink 26045 (+21); headroom 189 / 476 / 835 B. Both store
passes against master 5b7bed3 are now +429 / +444 / +416. Net of: a cycle error that names an edge really on the
cycle (backward walk over the Kahn residue, linear, error path only), `unlink()` returning the removed dependency
so `unlinkTasks` drops its `all().filter` scan, one `TaskStore.subtree()` for both descendant walks, dropping the
pair displacement in `#put`, and `clear()` also resetting `#kids` (+5 B). The reviewer measured the zero-behaviour
levers at about -60 B in isolation; with the M1 walk added they came out as a net +21..+36 B. `#pos` and `#seq` are
kept on purpose (event and history order is a compatibility commitment).

The 2026-11 row focus frame pass (a 2 px frame across the focused row in the chart and the pinned label column, SVG and
Canvas, so keyboard focus stays visible when the bar is off screen or under the column; WCAG 2.4.7 / 2.4.11;
`spec-focus-visible-offscreen.md`) is an accessibility fix and spends hard-gate headroom under the exemption rule. Final
cost against master c1c1b74 (gzip bytes): hello world 8380 -> 8380 (+0, 68 B left), `+ withRender + withInteraction`
21396 -> 21655 (+259, 105 B left), kitchen sink 26164 -> 26432 (+268, 448 B left); soft: `+ withIo` +9 (export selector),
`+ withRender` +258, `+ withTheme` +272, `+ withResponsive` +244, `+ withViewport` +245, `+ withEditHooks` +245,
`+ withRtl` +257, `+ withConflicts` +0. The first cut cost +130 / +129; review added a `focusin` listener so the SVG frame
follows DOM focus that moves without a render (M1), SVG forced-colors rules (`Highlight` on the ring and the frame, the
pinned column on `Canvas`; M4) and a 2 px stroke clamp (L1), about +120 B. Still under the spec's 320 B ceiling. The Canvas
half lives in the lazy chunk (0 B in every fixture). What kept it small: the frame's base CSS joins the existing ring
selector, the element reuses `el()`, and the row patch and the focus listener share one guarded `place()` (an identical-value
`setAttribute` still queues a MutationObserver record). The pinned-column frame is its own `offsetX + 1` wide rect, not a
clone of the `totalWidth` chart rect. **Lesson (verified by a CI bisect probe):** a present-but-unpainted rect
(`stroke:none`, `fill:none`) inside the pinned column `<svg>` was enough for linux Chromium to drop LCD subpixel text
antialiasing on the column labels (`timeline-scrolled-dark-header-pinned`); removing the rects restored master's baseline,
while the new dark token, the `:has`/forced-colors rules and the column overflow did not. The frame is therefore
`display:none` until the `:has(...:focus-visible)` rule shows it (`display:inline`, about +13 B). Keep decorative-only SVG
nodes out of the paint tree when they are invisible. The `:has()` rule, and every `@media` rule using it, must stay a separate rule (a UA
without `:has` drops the whole rule it appears in). The `focusin` listener sits on the HTML layer, not the `<svg>`: Chromium makes an SVG element with focus listeners a Tab stop (the a11y keyboard-nav specs caught it). The injected `<style>` test cap went 1000 -> 1400. Playwright resolves
`@fluxgantt/core` from `dist`, so rebuild the package before an e2e mutation check.

The 2026-11 grid editing pass (`withGridEditing`, PR G6, the last PR of the 4th gate's build-out window) is the model for
a feature that has to be small AND large: the mixin is an eager SHELL (`grid-editing/mixin.ts`) that only decides, synchronously,
whether a key or a gesture belongs to an editable cell (so `preventDefault` can stay synchronous) and keeps the open-editor
slot, while everything else (the `cell:edit-requested` event, the editor DOM and state machine, the parsers, the
calendar-aware commit, the announcements) is one lazy chunk (`grid-editing/editing-ui`, 5764 B minified gzip) fetched on
the first focus of an editable cell or the first edit. The shell added 814 B to the everything gate (39051 -> 39865) against
a 1909 B allowance, the hard fixtures 0 B. Levers that held: `aria-readonly` is set when a cell takes focus (from the same
`canEdit` the key claim uses) instead of by a pass over every cell (a per-paint cost at 2000 rows x 6 columns), the pointer
resolution (`colAt`, `hitTestRow`, the double-tap pair) lives in the lazy half and only the capture listener is eager, and the
column's `editor` validation is a few lines in `grid/columns.ts` (+108 B on `+ withGrid`). The cap arithmetic and the decision
not to raise the limit are in CLAUDE.md's decision log. Measured and kept lazy on purpose: touching `values.ts` for the editors
(it exports `hoursPerDay` and a shared reader instead), so the editors never build a second working-hours table.

The 2026-11 atomic-write pass (`updateTask` and its siblings plan before they write: the stored and draft dates are parsed and
the cascade is computed against the draft task, then the writes run; `duplicateTask` builds every copy's input first;
exemption rule, correctness) ended NET NEGATIVE against master 3d5c152 (gzip bytes): hello world -24 (8356, 92 B left),
`+ withRender + withInteraction` -18 (21731, 29 B left), kitchen sink -22 (26515), everything -32 (40046); soft -18..-32.
The first cut was +6 / +10 / +11 / +2 (1 B left on the interaction gate); review levers took about -40 B on each hard
fixture, all behaviour-neutral: `duplicateTask(taskId)` lets the map's `#requireTask` throw instead of calling it twice
(-5 hello / -7 interaction), `#spanNs` / `#sameInstant` read the calendar zone themselves instead of taking a `tz`
parameter (-13 / -10), inlining the one-line `#collectWithDescendants` wrapper (-6 / -8), dropping the same-instant guard
in `#applyCascadeShift` (a cascade shift is always strictly later, `cascade.ts`; -4 / -7), and
`const { id: _id, ...rest } = source` in `duplicateTask` (`TaskStore.add` re-stamps the timestamps and the literal
overwrites start/end/progress; -14 / -12). The M1 fix (parse `prev`'s dates in the plan step, and in `setProgress`) cost
about +11 B. Earlier cut levers: validating in the one writer rather than in the shared `#applyPatch` (-22 B), inlining
`#planCascade` (-10), `#applyCascadeShift` taking the shift object (-7), the `duplicateTask` rewrite (-14 vs the old loop).
Not kept: numeric validation in `updateTask` (+33 B), and a tolerant `#diffAndEmit` that would let a repair patch fix a
stored bad date (far above the 15 B budget).
Lesson: validate in the ONE caller that writes, not in the shared writer; a one-line wrapper or a parameter that every
call site passes the same value to is dead weight under gzip.

## Per-PR measurements moved from CLAUDE.md (verbatim, 2026-12-26)

Table re-measured 2026-11-13 after the grid-columns seam PR (G0: multi-consumer `handle.paintHooks`, `fixedLabelWidth`, `internal.announce`, the inert Canvas `grid` option and the `part: 'cell'` types). Against master 5440bf3 (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` 21655 -> 21749 (+94, 11 B left), kitchen sink 26432 -> 26535 (+103, 345 B left); soft fixtures +0 (`+ withIo`, `+ withConflicts`) .. +128 (`+ withRtl`). A feature seam, NOT an exemption claim; it is over the spec's +90 B per hard fixture by 4 / 13 B because the review asked for composition-time registration (hooks see the mount paint, `withRtl` always last, isolated dispatch, a writer that survives unmount), which cost about +14 / +21 B on top of the first cut. The new fourth gate is measured, not compared.

Table re-measured 2026-11-14 after the grid editing PR (G6: `withGridEditing`, `@fluxgantt/core/grid-editing`: inline cell editors). Against master 5f31ed6 (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` +0 (21749, 11 B left), kitchen sink +0 (26537, 343 B left), every other existing fixture +0 except `+ withRender + withGrid` 22377 -> 22533 (+156, soft: the `editor` column option is resolved and validated in `grid/columns.ts`, plus one `internal.gv` seam that hands the live view, the value reader and the unit to the editors). The everything gate went 39051 -> 40078 (+1027; 39865 before the PR review fixes, which added the synchronous double-click claim, the touch press listener and the `aria-readonly` removal), the 41.5 KiB limit is not raised (see the decision log); G6 used 1027 of the 1909 B it had under the 40960 B cap. The new soft fixture `+ withRender + withInteraction + withGrid + withGridEditing` is 29336 B (664 B OVER its 28 KiB reference, a soft warning), of which the eager shell `grid-editing/mixin.ts` is about +0.6 KiB over `+ withGrid` plus `withInteraction`. The shell only decides, synchronously, whether a key or gesture belongs to an editable cell (so `preventDefault` can stay synchronous, as in the grid's own keyboard model) and keeps the open-editor slot; everything else is the lazy `grid-editing/editing-ui` chunk (the `cell:edit-requested` event, the editor DOM and its state machine, `parse.ts`, the calendar-aware `commit.ts`, the announcements), fetched on the first focus of an editable cell or the first edit: 6505 B as a standalone minified bundle (esbuild, gzip -9; 7968 B as built, unminified, in tsup's chunk, which imports tsup's shared chunks), external, external in the size-limit fixtures, so in no budget. What kept the shell small: no `aria-readonly` pass over the cells (it is set when a cell takes focus, from the same `canEdit` the key claim uses), the double-click and double-tap resolution (`colAt`, `hitTestRow`, the touch pair) in the lazy half, and `startCellEdit` returning the shell's answer once the chunk has loaded and an optimistic `true` before. Measured and cheap by design: the editors cost nothing per cell or per mount (a 2000-row mount with the mixin composed is no slower than without it).

Table re-measured 2026-11-14 after the edit-hooks cells PR (G5: `withEditHooks` reports `part: 'cell'` + `columnId` when `withGrid` is composed; `collapseBelow` was already complete). Against master e6942c2 (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` +0 (21749, 11 B left), kitchen sink +0 (26537, 343 B left); soft `+ withRender + withEditHooks` 17397 -> 17478 (+81), `+ withRender + withGrid` 22203 -> 22377 (+174), every other fixture +0. The everything gate went 38795 -> 39051 (+256), the sum of those two (both mixins are composed there); limit and baseline unchanged (G5 is not in the build-out window), so G6 has 1909 B of measured growth left under the 40960 B cap (was 2165). The cost is one internal optional `internal.colAt(target, x, y)` (set by `withGrid`, read by `withEditHooks`; returns `[columnId, row]`: a `data-column-id` ancestor, else the pinned column's blank part resolved by x against the column offsets and by y against the header and row height) plus the `Hit`-as-payload plumbing in `edit-hooks/mixin.ts` (review lever, about -45 B); the grid-side half is the larger one so no hard fixture pays for it. The review fix that makes a gesture count in the full row height (not just the text band) cost about +57 B on the grid side. Canvas needed no new code (G2's `hitTestRow().columnId`).

Measured after the atomic-write fix (`fix/update-task-atomic`; `updateTask`/`moveTask`/`resizeTask`/`setProgress`/`duplicateTask` parse the stored and draft dates and compute the cascade BEFORE the first write, so a throw changes nothing; a correctness fix under the exemption rule, which in the end cost no net bytes). Against master 3d5c152 (gzip bytes): hello world 8380 -> 8356 (-24, 92 B left), `+ withRender + withInteraction` 21749 -> 21731 (-18, 29 B left of 21760), kitchen sink 26537 -> 26515 (-22, 365 B left), everything composed 40078 -> 40046 (-32, 2450 B left); soft fixtures -18..-32 (`+ withIo` -27, `+ withRender` -22, `+ withEditHooks` -24, `+ withRtl` -18). The fix itself is about +40 B; behaviour-neutral levers in `gantt.ts` paid for it (see `size-history.md`). Numeric validation of `progress` / `duration` in `updateTask` was measured at about +33 B on the interaction gate and is NOT in (documented in its TSDoc as the caller's responsibility); it needs its own bytes or an owner decision.

Table re-measured 2026-11-13 after the grid columns PR (G1: `@fluxgantt/core/grid`, the SVG painter, `exportGridCsv`). Against master 88f4e8c (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` +0 (21749, 11 B left), kitchen sink 26535 -> 26537 (+2, from `writeRow` becoming an exported symbol of `io/csv.ts`; 343 B left); every other existing fixture +0 except `+ withIo` -3; the new `+ withRender + withGrid` soft fixture is 20555 B (75 B OVER its 20 KiB reference, a soft warning: the review fixes cost +401 B). The everything gate went 32877 -> 37274 (+4397 B) because it now composes `withGrid`, and is re-based under the build-out window (see the decision log).

Table re-measured 2026-11-13 after the grid Canvas PR (G2: the grid painted on the Canvas renderer from the lazy `grid/canvas-grid` chunk). Against master 8199489 (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` +0 (21749, 11 B left), kitchen sink +0 (26537, 343 B left); every other existing soft fixture +0; `+ withRender + withGrid` 20555 -> 20639 (+84, the dynamic `import()` glue, the painter loader, the apply error guard and the removal of the old warning; 159 B over its 20 KiB reference, a soft warning) and the everything gate 37274 -> 37397 (+123). The painter and the Canvas renderer changes are in the lazy Canvas chunks, which no fixture measures: the renderer chunk grew 12390 -> 12601 B gzip (+211, an isolated esbuild bundle of `canvas-renderer.ts`) and the new `grid/canvas-grid` chunk is 1355 B gzip (as emitted by tsup), so a Canvas chart with the grid downloads about +1.5 KiB gzip more than one without. The size-limit fixtures treat `*canvas-grid.js` as external, like the other two lazy chunks.

Measured after the DependencyStore index PR (`perf/dependency-indexes`) on top of the TaskStore index PR (`perf/store-indexes`) on top of the keyboard move/resize/link PR. Together the two store PRs cost +429 / +444 / +416 B on the three hard fixtures (+189..+439 B on the soft ones), spent under the exemption rule: hello world 7830 -> 8259, `+ withInteraction` 20840 -> 21284, kitchen sink 25629 -> 26045. Soft fixtures over their reference limit (warnings only, as measured 2026-11-12 on the focus-frame branch): `+ withRender` (15957 vs 15360 B), `+ withTheme` (16656 vs 16384 B), `+ withResponsive` (23123 vs 21504 B), `+ withViewport` (16867 vs 16384 B), `+ withConflicts` (10322 vs 10240 B), `+ withEditHooks` (17306 vs 16384 B) and `+ withRtl` (16402 vs 15872 B); mostly master drift, the frame adds +248..+272 to the render ones.

Table re-measured 2026-11-12 after the row focus frame PR (`fix/focus-visible-offscreen`, WCAG 2.4.7 / 2.4.11, renderer-only, spent under the exemption rule): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` 21396 -> 21655 (+259, 105 B left), kitchen sink 26164 -> 26432 (+268, 448 B left); soft fixtures +0..+283 (review round: focus-follow listener, own column rect, forced-colors rules). Master had drifted from the previous paragraph's figures (the `task:updated` work, among others); the table now shows master + this PR.

Table re-measured 2026-11-13 after the grid column resize PR (G3: `resizeGridColumn`, the `column:resized` event, the SVG drag handles, the Canvas header-band drag in the lazy chunk, Alt+Arrow on a focused column header, `internal.announce` through `grid/announce.ts`). Against master 2233a76 (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` +0 (21749, 11 B left), kitchen sink +0 (26537, 343 B left), every other fixture without the grid +0; `+ withRender + withGrid` 20639 -> 22011 (+1372, soft, over its 20 KiB reference: a warning); the everything gate 37397 -> 38631 (+1234) because it composes `withGrid`, re-based under the build-out window (see the decision log). The drag, the header key actions and the focus frame are a LAZY chunk (`grid/resize-ui`, 4031 B raw / 1664 B gzip as built, loaded on the first pointer-over a handle, header focus or drag/key, external in the size-limit fixtures like `canvas-grid`), so they are in no fixture; review round 1 moved them there (everything 39189 -> 38631, -558 B). The Canvas renderer edits (a focused column header survives the a11y rebuild and gets a frame) are in the lazy Canvas chunk and cost 0 B in every fixture.

Table re-measured 2026-11-13 after the grid keyboard cell navigation PR (G4: the APG treegrid model in `grid/resize.ts` + the lazy `grid/resize-ui.ts`: row mode, cell mode, header mode, column memory, Right/Left expand/collapse/parent, Ctrl+Home/End, the SVG cell ring, the Canvas cell restore and ring). Against master e51f0ec (gzip bytes): hello world +0 (8380, 68 B left), `+ withRender + withInteraction` +0 (21749, 11 B left), kitchen sink +0 (26537, 343 B left), every other fixture without the grid +0; `+ withRender + withGrid` 22011 -> 22203 (+192, soft, over its 20 KiB reference: a warning); the everything gate 38631 -> 38795 (+164). Review fixes (PR #147): every bare Left/Right in row mode is claimed (no `aria-expanded`/`aria-level` read, -45 B), Tab/Shift+Tab from a cell or header focuses the roving row first so the chart is one Tab stop both ways, and a field inside a row keeps its keys (together +44 B on everything, +41 on `+ withGrid`; the claim rule is one exported `claims()` shared by the eager and lazy halves). `keyboard-nav.ts` and `interaction/` are not edited: the whole model is a capture listener on the container, installed by `withGrid`. Only the decision which keys to claim (so `preventDefault` stays synchronous) is eager; every ACTION (cell moves, expand/collapse, move to the parent, header moves, resize) runs from the lazy `grid/resize-ui` chunk, and the actions read where focus IS when they run, so keys that arrive before the chunk has loaded apply in order. The first cut kept the Up/Down/Escape header moves eager and cost +240 B (everything 38871); queueing them with the rest cost nothing and saved 120 B. As a standalone minified bundle (esbuild, gzip -9) the lazy `resize-ui` grew 1398 -> 2554 B (+1156, after the review fixes; 2703 B gzip as built, unminified, in tsup's chunk) and `canvas-grid` 2802 -> 2854 B (+50, `paintCell`); both are external in the size-limit fixtures, so they are in no budget. The Canvas renderer edits (a focused cell survives the a11y rebuild, no bar ring in cell mode, `paintCell`) are in the lazy Canvas chunk: 0 B in every fixture. The SVG cell ring is one lazily created sticky `div` in the layer (not a node of the pinned svg, per the LCD lesson below) and carries its own row-frame CSS rule, so it costs nothing eager.

Decision log: 2026-11-13 fourth hard gate (owner decision): added "Everything composed (all mixins incl. grid + grid editing)" (`size-limit/everything.js`), which composes every opt-in mixin that exists (io, render, interaction, theme, viewport, conflicts, edit-hooks, rtl, responsive; `withGrid` and `withGridEditing` join in their own PRs). The kitchen sink is unchanged and stays WITHOUT the opt-in mixins. Limit = measured x 1.10 rounded up to the next 0.25 KiB (256 B): at G0, 32877 B x 1.10 = 36165 B -> 35.5 KiB (36352 B, +10.6%). The gate is created before any grid code merges so the grid never lands unguarded. Build-out window: each grid PR that adds code to the fixture (G1 columns, G3 resize, G4 keyboard, G6 editing) re-bases the limit and the `size-limit/baselines.json` value with the same formula against its own measurement, arithmetic in the PR body, capped at 44 KiB; the limit is frozen once G6 merges, after which raising it needs an explicit owner decision recorded here. The grid soft fixtures are report-only. G1 re-base (2026-11-13): `withGrid` joined `everything.js`, measured 37274 B; 37274 B x 1.10 = 41001 B -> 40.25 KiB (41216 B, +10.6%), under the 44 KiB cap; baseline 32877 -> 37274. Remaining window: G4 (keyboard), G6 (editing). G2 re-base (2026-11-13): the Canvas painter is a lazy chunk, so the gate moved only +123 B, to 37397 B; 37397 B x 1.10 = 41137 B -> 40.25 KiB (41216 B, +10.2%): the formula lands on the same step, so the limit is unchanged; baseline 37274 -> 37397. G3 re-base (2026-11-13, after review): resize joined the grid, measured 38631 B. Formula: 38631 B x 1.10 = 42494 B -> ceil(42494 / 256) x 256 = 42496 B = 41.5 KiB (+10.0%), under the 44 KiB cap. Spec 11.2 per-PR bound: the raise over the previous limit (40.25 KiB = 41216 B) may be at most 1.10 x the bytes G3 adds (38631 - 37397 = 1234 B, 1357 B with 1.10): the limit may reach 41216 + 1357 = 42573 B, and 42496 B is under it (a raise of 1280 B). Baseline 37397 -> 38631. G4 re-base (2026-11-13, after review): keyboard cell navigation joined the grid, measured 38795 B (+164 B). Formula: 38795 B x 1.10 = 42675 B -> ceil(42675 / 256) x 256 = 42752 B = 41.75 KiB. Spec 11.2 per-PR bound: the raise over the previous limit (41.5 KiB = 42496 B) may be at most 1.10 x the bytes G4 adds (38795 - 38631 = 164 B, 180 B with 1.10), so the limit may reach 42496 + 180 = 42676 B; 42752 B (a raise of 256 B) is OVER the bound, so the limit is NOT raised and stays 41.5 KiB (42496 B), which leaves 3701 B of headroom (9.5% of the measurement, 0.5 points under the formula's 10%). Cap check for the rest of the window: the largest measurement that keeps the formula limit under 44 KiB is 45056 / 1.10 = 40960 B, so G6 (editing) has 40960 - 38795 = 2165 B. The hard baseline stays 38631 (it records the size at the last re-base, and `size-gates.test.mjs` pins limit = ceil(baseline x 1.10 / 256) x 256). G6 (2026-11-14) CLOSES THE WINDOW: grid editing joined the fixture, measured 40078 B (+1027 B over G5's 39051 B, +1447 B over the 38631 B baseline). Formula: 40078 B x 1.10 = 44086 B -> ceil(44086 / 256) x 256 = 44288 B = 43.25 KiB (under the 44 KiB cap). Spec 11.2 per-PR bound: the raise over the previous limit (41.5 KiB = 42496 B) may be at most 1.10 x the bytes THE PR ADDS, which is G6's own 1027 B (1130 B with 1.10; the cumulative bytes since the baseline would be 1447 B, but G4 and G5 were each measured against what they added, so G6 is too), so the limit may reach 42496 + 1130 = 43626 B; 44288 B (a raise of 1792 B) is OVER the bound by 662 B, so, as at G4 and G5, the limit is NOT raised and stays 41.5 KiB (42496 B), which leaves 2418 B of headroom (6.0% of the measurement, 4 points under the formula's 10%). The hard baseline stays 38631 (`size-gates.test.mjs` pins limit = ceil(baseline x 1.10 / 256) x 256; a baseline of 40078 would pin 43.25 KiB). **The build-out window is now CLOSED: the everything limit is FROZEN at 41.5 KiB, and raising it needs an explicit owner decision recorded here** (the option on the table is the formula's 43.25 KiB, 662 B over the per-PR bound; a feature that does not fit in the 2418 B must find its own bytes, as for every other gate).
