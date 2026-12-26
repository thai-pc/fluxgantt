<div align="center">

# FluxGantt

**The Modern MIT-Licensed Gantt Chart Library**

TypeScript-first · headless · framework-agnostic

`Drag tasks. Compute the critical path. Ship MIT.`

[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1.svg)](./LICENSE)

</div>

---

FluxGantt is a TypeScript-first, MIT-licensed Gantt chart library for developers who embed a Gantt
in their own product. Its MIT core includes the critical path (which the MIT editions of dhtmlx,
Bryntum and SVAR keep behind their paid tiers), and its licence never charges extra for SaaS use.
Its headless core is fully decoupled from rendering, renders to SVG (Canvas fallback
above 2000 tasks), and does all date/time math with the Temporal API.

> [!NOTE]
> **0.x — the API is still stabilizing pre-1.0.** Published and installable. A minor bump may
> change an exported type or an event name; a patch never does, and symbols tagged `@beta` may
> change in any minor. See the [stability policy](https://github.com/thai-pc/fluxgantt/blob/master/STABILITY.md) and `CHANGELOG.md` in each package.

![Dragging a task in FluxGantt pushes its successors along with it, in auto scheduling mode](docs/launch/assets/dependency-cascade.gif)

## Install

```bash
pnpm add @fluxgantt/core        # headless engine + SVG renderer
pnpm add @fluxgantt/react       # optional: React 18/19 wrapper
pnpm add @fluxgantt/vue         # optional: Vue 3 wrapper
pnpm add @fluxgantt/svelte      # optional: Svelte 5 wrapper
pnpm add @fluxgantt/angular     # optional: Angular 22 wrapper
```

## Quick start

Render a chart in ~15 lines (same code as
[`examples/plain-html-demo`](./examples/plain-html-demo);
[open it on StackBlitz](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/vanilla?file=src%2Fmain.ts&title=FluxGantt%20vanilla)):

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

Core needs `globalThis.Temporal`. In a browser without native Temporal (check your
targets) or in Node 22/24, `pnpm add @js-temporal/polyfill` and run this once, before the code
above (the examples do it in `src/temporal.ts`):

```ts
import { Temporal } from '@js-temporal/polyfill';

// Once, before the first createGantt(). A no-op where Temporal is native.
(globalThis as unknown as { Temporal?: typeof Temporal }).Temporal ??= Temporal;
```

Using React or Vue? See [`examples/react-vite-demo`](./examples/react-vite-demo)
([open on StackBlitz](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/react?file=src%2FApp.tsx&title=FluxGantt%20React)) and
[`examples/vue-vite-demo`](./examples/vue-vite-demo)
([open on StackBlitz](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/vue?file=src%2FApp.vue&title=FluxGantt%20Vue)).
## Features (Core, MIT)

- **Headless engine** — `createGantt()` needs no DOM. Schedule on the server, in a Worker, or in a
  test with no jsdom.
- **Rendering** — SVG renderer, zero required host CSS (inline `--fg-*` fallbacks); automatic
  Canvas fallback above 2000 tasks.
- **Dependencies** — FS / SS / FF / SF, with lag/lead; cycles rejected.
- **Hierarchy** — parent/child tasks, cascade remove, summary bars with rollup.
- **Critical path** — CPM (`computeCriticalPath()`), distinguishable without color (dashed outline). Finished tasks (`progress` 1) are never marked critical.
- **Interactions** — drag to move / resize / create dependency; keyboard navigation; opt-in cascade.
- **Working calendar** — Temporal-based, DST-correct working-hours math.
- **Theming** — `withTheme()` for light/dark switching over `--fg-*` design tokens.
- **Responsive & touch** — `withResponsive()` adapts density, label column and hit targets to a
  coarse pointer, and owns panning so touch drags never fight the browser.
- **i18n** — host-injected message functions; dates localized through `Intl`.
- **Accessibility** — ARIA `treegrid`, focus indicators, `prefers-reduced-motion`; WCAG 2.1 AA.
- **Export / import** — JSON, CSV, SVG, PNG; strict, validated import.
- **Wrappers** — `@fluxgantt/react` (`<FluxGantt>` + `useFluxGantt`), `@fluxgantt/vue`,
  `@fluxgantt/svelte`, `@fluxgantt/angular`.

## Bundle size

Rendering, interaction, IO, theming and responsive behaviour are **opt-in mixins on separate
subpath exports**, so you download what you compose and nothing else. Measured with `pnpm size`
(gzip, ESM bundler output, **excluding the Temporal polyfill** — see below). The `createGantt()`,
`+ withRender + withInteraction`, `+ withIo + withRender + withInteraction` and every-mixin rows are
hard budgets that fail CI; the others are tracked report-only:

| What you compose | gzip |
|---|---|
| `createGantt()` — headless engine only | **<!--sz:hello.2-->9.05<!--/sz--> KiB** |
| `+ withIo` | <!--sz:io.2-->14.26<!--/sz--> KiB |
| `+ withRender` — a painted chart | <!--sz:render.2-->16.63<!--/sz--> KiB |
| `+ withRender + withInteraction` — a fully editable chart | **<!--sz:editable.2-->22.11<!--/sz--> KiB** |
| `+ withRender + withTheme` | <!--sz:theme.2-->17.31<!--/sz--> KiB |
| `+ withRender + withInteraction + withResponsive` | <!--sz:responsive.2-->23.57<!--/sz--> KiB |
| `+ withIo + withRender + withInteraction` | <!--sz:kitchen.2-->26.92<!--/sz--> KiB |
| Every mixin composed (incl. grid and grid editing) | <!--sz:everything.2-->39.77<!--/sz--> KiB |

**These figures exclude the Temporal polyfill.** Core reads `globalThis.Temporal` and ships no
polyfill. Runtimes without native Temporal (Node 22/24, older browsers) need `@js-temporal/polyfill`, about **45.8 KiB gzip**
(`0.5.1` with its `jsbi` dependency, minified), so on those runtimes add that to every row above
(an editable chart is then ~68 KiB). Runtimes with native Temporal pay nothing.
The install is shown in the setup section above.

Required host CSS: **none** — every visual property is written inline with a `--fg-*` token
fallback, so a stylesheet is only needed to *override* defaults.

For context, `dhtmlx-gantt@10.1.2` (the MIT Community edition) is **336 KiB gzip** including its
required stylesheet, and `frappe-gantt@1.4.2` is **15.9 KiB** — smaller than an editable FluxGantt
chart, because it has no critical path, no dependency types beyond finish-to-start, no working-hours
calendar and no types. Those figures come from
[`tooling/scripts/measure-competitor-bundles.mjs`](./tooling/scripts/measure-competitor-bundles.mjs),
which packs each library from npm at a pinned version and gzips its own entry point, so you can
re-run them. The full breakdown, including where FluxGantt loses, is in
the docs site's [comparison page](https://fluxgantt.thai-pc.com/docs/comparison).

## Tiers

| Tier | Price | Includes |
|---|---|---|
| **Core** (MIT) | Free | Rendering, dependencies (FS/SS/FF/SF), hierarchy, critical path, React/Vue/Svelte/Angular, export PNG/SVG/JSON/CSV |
| **Pro** (perpetual) | About $600–800/dev, **planned, not yet on sale** | Resource view + leveling, baselines, constraints, MS Project XML I/O, PDF branding. 12 months of updates, optional renewal. Use in SaaS products allowed, no OEM surcharge |

Only the **Core** tier exists today. There is no hosted Cloud plan on the roadmap.

## Repo layout (monorepo — pnpm + turbo)

```
packages/    core, react, vue, svelte, angular, mcp (published); ai, msproject, cloud-sdk (empty placeholders)
examples/    demos per framework + feature (plain-html, react-vite, vue-vite)
apps/        landing, playground (placeholders)
docs/        product spec, launch drafts + assets (the docs SITE has its own repository)
tooling/     eslint-config, tsconfig, scripts
tests/       e2e, visual, a11y, mobile, performance (Playwright)
```

## Getting started with development

```bash
pnpm install
pnpm build        # turbo builds all packages
pnpm test         # unit tests (vitest)
pnpm test:e2e     # e2e (playwright)
pnpm lint && pnpm typecheck
```

Requirements: Node >= 22.19 (see `.nvmrc` for the exact pinned version), pnpm 10+.

## Links

- **Docs site** — https://fluxgantt.thai-pc.com (Vocs). Its source lives in a separate repository; see
  [`RELEASING.md`](./RELEASING.md#docs-site-cloudflare-workers).
- **Examples** — [`examples/plain-html-demo`](./examples/plain-html-demo) (six pages: editable,
  read-only, selection, collapse, i18n, responsive) ·
  [`examples/react-vite-demo`](./examples/react-vite-demo) ·
  [`examples/vue-vite-demo`](./examples/vue-vite-demo). Each runs with
  `pnpm --filter <name> dev`; the catalogue is on the docs site's
  [examples page](https://fluxgantt.thai-pc.com/docs/examples).
  Open on StackBlitz, built from the latest npm release:
  [vanilla](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/vanilla?file=src%2Fmain.ts&title=FluxGantt%20vanilla) · [React](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/react?file=src%2FApp.tsx&title=FluxGantt%20React) · [Vue](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/vue?file=src%2FApp.vue&title=FluxGantt%20Vue) · [Svelte](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/svelte?file=src%2FApp.svelte&title=FluxGantt%20Svelte) · [Angular](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/angular?file=src%2Fapp.ts&title=FluxGantt%20Angular) · [headless](https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/headless?file=index.mjs&title=FluxGantt%20headless).
- **Comparison** vs dhtmlx, Bryntum, SVAR and Frappe —
  [https://fluxgantt.thai-pc.com/docs/comparison](https://fluxgantt.thai-pc.com/docs/comparison)

## Docs for AI / contributors

- [`CLAUDE.md`](./CLAUDE.md) — high-level context + golden rules
- [`.claude/rules/`](./.claude/rules) — architecture, conventions, testing, **security**
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — contribution workflow
- [`RELEASING.md`](./RELEASING.md) — how a version reaches npm (changesets)

## License

Core: [MIT](./LICENSE). Pro (planned) under a separate commercial license.
