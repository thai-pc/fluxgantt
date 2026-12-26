# FluxGantt — AI Context (CLAUDE.md)

> A TypeScript-first, MIT-licensed Gantt chart library. Headless engine decoupled from rendering.
> Source spec: `docs/fluxgantt-spec.md` (living document, v0.1.0).

This file is the context entry point for AI. Details are split into rules under `.claude/rules/`.
**Before coding, read the relevant rule.**

## Rules (read as needed)
- @.claude/rules/project-overview.md — product, tiers, monetization, roadmap
- @.claude/rules/architecture.md — layered architecture, design principles, type system
- @.claude/rules/coding-conventions.md — naming, file layout, API style
- @.claude/rules/testing.md — testing strategy (vitest, playwright, fast-check)
- @.claude/rules/security.md — **MUST read** before touching IO/auth/cloud/AI

## Stability policy
The API report is the lock and the TSDoc tag decides the tier (stable, `@beta`, `@deprecated`): read
[`STABILITY.md`](https://github.com/thai-pc/fluxgantt/blob/master/STABILITY.md) before changing an exported symbol. A report change needs a minor changeset.

## Golden rules (summary, do not violate)
1. **Headless first** — core runs without a DOM (Node/Workers/tests). No DOM API imports in `store/`, `compute/`, or pure-data `io`.
2. **Framework-agnostic core** — `@fluxgantt/core` must NOT import `react`/`vue`/`svelte`. Framework opinions live only in wrappers.
3. **Date = Temporal API**, never native `Date` for any computation (timezone/DST). Native `Date` only at the I/O boundary.
4. **TypeScript strict** — no implicit `any`, branded IDs (`TaskId`, `ResourceId`...) never mixed.
5. **Tree-shakable + bundle budget** — the `Gantt` facade is a base class plus opt-in mixins on their own subpath exports (`@fluxgantt/core/io`, `/render`, `/interaction`, ...), because class prototype methods never tree-shake. Non-core features are plugins. Fixtures live in `packages/core/size-limit/` and are measured as ESM gzip by `size-limit`.

   **Policy (re-based 2026-11, owner-approved).** The budget protects the order of magnitude (we are 4-6x smaller than the nearest competitors), not every hundred bytes. Byte-level limits on every fixture had begun to block performance fixes and push architecture toward monkey-patching.
   - **Four HARD gates fail CI** (`.size-limit.json`, `pnpm --filter @fluxgantt/core size:hard`): hello world, `+ withRender + withInteraction`, the kitchen sink, and everything composed (`size-limit/everything.js`: every opt-in mixin, incl. grid and grid editing). Each limit is ~10% over the size measured at the re-base, rounded up to the next 0.25 KiB.
   - **Ten SOFT fixtures are report-only** (`.size-limit.soft.json`, `size:soft`): measured and printed on every CI run, never failing it. Their old limits stay as reference budgets. The report warns (GitHub `::warning`) when a soft fixture is over its reference limit or grew more than 5% against `size-limit/baselines.json` (the master sizes at the re-base; refresh with `pnpm --filter @fluxgantt/core size:baseline` when a change is deliberate).
   - `pnpm size` (from `packages/core`, or the root via turbo) prints all fourteen fixtures and exits non-zero only if a hard gate fails. `size:headroom` (non-fatal CI step) warns when a hard gate has less than 25% of its allotted headroom (limit minus re-base size) left.

   The Measured column below was re-measured 2026-12-25 on master `94a69a1` (`core@0.15.0` plus #198); the dated paragraphs after it are history.

   | Fixture | Tier | Measured (B / KiB) | Limit |
   |---|---|---|---|
   | `createGantt()` only (hello world) | **hard** | 9447 / 9.23 | 9.25 KiB |
   | `+ withRender + withInteraction` | **hard** | 22862 / 22.33 | 22.5 KiB |
   | kitchen sink (io + render + interaction) | **hard** | 27780 / 27.13 | 27.25 KiB |
   | everything composed (every mixin, `size-limit/everything.js`) | **hard (4th)** | 40914 / 39.96 | 41.5 KiB |
   | `+ withIo` | soft | 14607 / 14.26 | 14 KiB |
   | `+ withRender` | soft | 17034 / 16.63 | 15 KiB |
   | `+ withRender + withTheme` | soft | 17730 / 17.31 | 16 KiB |
   | `+ withRender + withInteraction + withResponsive` | soft | 24134 / 23.57 | 21 KiB |
   | `+ withRender + withViewport` | soft | 17990 / 17.57 | 16 KiB |
   | `+ withConflicts` (headless) | soft | 10666 / 10.42 | 10 KiB |
   | `+ withRender + withEditHooks` | soft | 18453 / 18.02 | 16 KiB |
   | `+ withRender + withRtl` | soft | 17537 / 17.13 | 15.5 KiB |
   | `+ withRender + withGrid` | soft | 23630 / 23.08 | 20 KiB |
   | `+ withRender + withInteraction + withGrid + withGridEditing` | soft | 30259 / 29.55 | 28 KiB |

   **Exemption rule.** A correctness, security, accessibility or performance fix MAY consume hard-gate headroom; state the byte cost in the PR. New features must still find their own bytes: "change the shape, not the budget" stays the default for features (see `.claude/rules/size-history.md` for which levers win under gzip). **Raising a hard limit again requires an explicit owner decision recorded here**, with the date and reason. Do not raise a limit to fit a feature.

   Decision log: 2026-11-13 (owner decision): added the fourth hard gate, everything composed (`size-limit/everything.js`). Its build-out window is CLOSED and the limit is FROZEN at 41.5 KiB; raising it needs an explicit owner decision recorded here. The arithmetic is in `.claude/rules/size-history.md`.

   Decision log: 2026-12-23 (owner decision): "Base + withRender + withInteraction" raised 21.25 -> 21.5 KiB (21760 -> 22016 B). Reason: correctness (input validation). Measured 21746 B before and 21796 B after rejecting an empty task id and an unknown dependency type (+50 B), 36 B over the old limit; 220 B left. No other limit moved. Hello world is 8441 B (7 B left), so the `constraint.date`, no-working-time calendar and calendar/time-zone checks are not in.

   Decision log: 2026-12-23 (owner decision): hello world raised 8.25 -> 8.5 KiB (8448 -> 8704 B). Reason: correctness (input validation: constraint dates, calendar time zone / hours / holidays, calendars with no working time). Measured 8441 B before and 8570 B after (+129 B), 122 B over the old limit; 134 B left. No other limit moved. The other hard gates after the same change: `+ withRender + withInteraction` 21923 (93 B left), kitchen sink 26742 (138 B), everything 40258 (2238 B).

   Decision log: 2026-12-23 (owner decision): hello world raised 8.5 -> 9.25 KiB (9472 B), "Base + withRender + withInteraction" 21.5 -> 22.25 KiB (22784 B), kitchen sink 26.25 -> 27 KiB (27648 B). Reason: security (a few huge lags or dates centuries apart froze the page: working-hour arithmetic walked one day at a time). Skipping whole weeks moves the closed form that only the conflict detector had into `working-calendar.ts`. Measured 8560 -> 9246, 21855 -> 22566, 26783 -> 27425 and everything 40361 -> 40496 (gzip bytes), leaving 226 / 218 / 223 B; the everything limit is unchanged.

   Decision log: 2026-12-27 (owner decision): task constraints moved from Pro to the MIT core, and "Base + withRender + withInteraction" raised 22.25 -> 22.5 KiB (23040 B), kitchen sink 27 -> 27.25 KiB (27904 B). Reason: a feature (`task.constraint` was accepted and ignored). Measured 9271 -> 9447, 22642 -> 22862, 27566 -> 27780 and everything 40721 -> 40914 (gzip bytes), leaving 25 / 178 / 124 B; the hello world and everything limits are unchanged. The headline table above was re-measured for this change; the soft rows were not.

   Decision log: 2026-11 re-base: 9 / 19.5 / 24 KiB -> 8.25 / 21.25 / 26.25 KiB (hello world was tightened, the other two loosened). Arithmetic: 7526 B x 1.10 = 8279 B -> 8.25 KiB (8448 B, +12.2%); 19616 B x 1.10 = 21578 B -> 21.25 KiB (21760 B, +10.9%); 24421 B x 1.10 = 26863 B -> 26.25 KiB (26880 B, +10.1%).

   **Headline sizes EXCLUDE the Temporal polyfill.** Core reads `globalThis.Temporal` and bundles no polyfill. Runtimes without native Temporal need `@js-temporal/polyfill` (peer dependency, optional at runtime): Node 22/24 and older browsers (checked 2026-11-12: Playwright Chromium 153, Firefox 155 and WebKit 26.6 all expose `Temporal` natively, Node 24.21 does not; re-check before each release). The polyfill is ~45.8 KiB gzip (46,863 B: `@js-temporal/polyfill@0.5.1` plus its `jsbi` dependency, esbuild-minified ESM, gzip -9), so on such a runtime the ~9 KiB hello world is ~55 KiB in total, and an editable chart ~68 KiB. Any size claim in the README, docs or launch copy must say "excluding the Temporal polyfill" and give that figure. The competitor figures (dhtmlx, Frappe) do not need a polyfill.

   History, the measured lever passes and the lessons (including the template-literal CSS trap) are in `.claude/rules/size-history.md`; read it before trying to shave bytes.
6. **Tier-gate correctly** — MIT core keeps critical path, all wrappers (React/Vue/Svelte/Angular) and basic/custom grid columns. Pro (perpetual, planned, not yet on sale) = resources/leveling, baselines, MS Project XML, PDF branding. No watermark. Don't cram Pro code into `core`. The hosted Cloud tier (multiplayer/AI auto-schedule) is **not committed** since the 2026-11 strategy revision — see `.claude/rules/project-overview.md`.
7. **Every new feature ships with tests.** See `.claude/rules/testing.md`.
8. **Security**: validate every external input (file import, share link, API). See `.claude/rules/security.md`.
9. **Language**: chat with the user in **Vietnamese**; but **all code, comments, identifiers, docs, commit messages, and PRs are written in English** (professional international OSS standard). Don't back-translate old files unless asked.

## Locked tech stack
TypeScript 6 strict · ESM-first (tsup dual) · ES2022 · pnpm workspaces + turbo · changesets ·
vitest (unit) · playwright (e2e/visual) · @testing-library (wrappers) · Temporal polyfill ·
Stripe (Pro checkout) · Vocs (docs). Yjs only for the on-demand sync adapter. The former Cloud backend stack (Hono + Postgres + Drizzle + Better-Auth, Stripe subscriptions) is exploratory, not locked (2026-11 strategy revision).

## Repo layout
`packages/*` (published: core, react, vue, svelte, angular, mcp; empty placeholders: ai, msproject, cloud-sdk) ·
`examples/*` · `apps/*` (landing, playground placeholders) · `docs/` (spec, launch drafts) · `tooling/*` · `tests/*` (e2e/visual/a11y/performance) · `.changeset/`.

## Common commands (after setup)
```bash
pnpm install
pnpm -r build          # build all packages via turbo
pnpm -r test           # unit tests (vitest)
pnpm test:e2e          # playwright
pnpm lint && pnpm typecheck
pnpm changeset         # create a changeset before releasing
pnpm api:update        # after a build: regenerate packages/*/etc/*.api.md (public API lock; `pnpm api:check` verifies)
```

## Current stage
**Wave 1 (Core MIT MVP) — shipped and published** (first npm release 2026-09-24). Since 2026-12-26 all
six packages are on npm: `core`, `react`, `vue`, `svelte`, `angular` and `mcp`. Check the registry for
current versions.

Shipped: reactive TaskStore, SVG + Canvas renderers, drag, dependencies, critical path, grid columns and
cell editing (`@beta`), the four wrappers, export, theming, i18n scaffold, responsive/touch, the MCP server
and `llms.txt`, docs. Not started: the public launch (drafts in `docs/launch/`) and Wave 2 (Pro). No Pro
unless explicitly requested.

Releases are routine: land a changeset, and merging the bot's "version packages" PR publishes through npm
trusted publishing. The docs site is **its own repository** (split out of `apps/docs` with history, 2026-11),
live at `https://fluxgantt.thai-pc.com`, a Cloudflare Worker (static assets) deployed by pushing to that
repo's `main`. A feature PR that changes documented behaviour needs a matching docs-repo PR. See
`RELEASING.md` → Docs site.

**2026-11 strategy revision** (owner-approved, from `.claude/work/audit-architecture-fable.md` S1/S3/S4):
the MIT-tier rivals are DHTMLX Gantt 10 Community, SVAR Gantt and Bryntum 8 Community, not Frappe;
Pro is planned as a ~$600–800/dev perpetual licence that allows SaaS use with no OEM surcharge (not
on sale); the hosted Cloud tier is off the committed roadmap, replaced by an MIT MCP server +
`llms.txt` and a Yjs sync adapter built only on pre-sold demand. Details in
`.claude/rules/project-overview.md`.

Consequence for anything you write here: the published surface is now a **compatibility
commitment**. A change to an exported type, an event name or a subpath export needs a changeset
and a reason, not just a passing test.
