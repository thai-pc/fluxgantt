# Show HN — draft

Not published. Spec §9.1 (Week 8) and §15.2 call for a Show HN post; this is the draft, kept in the
repo so it can be reviewed and edited like anything else.

**Send only when all three are true:**

1. ~~`@fluxgantt/core` is published to npm.~~ **Done** — `0.2.0` on npm since 2026-09-24.
2. ~~The docs site is deployed at a public URL (`https://fluxgantt.thai-pc.com`).~~ **Done** — it is live
   (`RELEASING.md` → Docs site).
3. ~~The three demo GIFs exist.~~ **Done** — `docs/launch/assets/*.gif`. A Gantt library submitted without a moving picture of a bar being
   dragged will be ignored.

Timing per §15.2: Tuesday, ~08:00 PT.

---

## Title

The 80-character limit is the real constraint. Candidates, all measured:

> Show HN: FluxGantt – MIT Gantt chart library, <!--sz:hello.1-->9.1<!--/sz--> KiB headless core, TypeScript — 79 chars

> Show HN: FluxGantt – a TypeScript-first, MIT-licensed Gantt chart library — 73 chars

> Show HN: FluxGantt – an MIT Gantt library with a headless <!--sz:hello.1-->9.1<!--/sz--> KiB core — 70 chars

Recommend the first. The number is the differentiator and putting it in the title makes the
comparison argument before anyone clicks.

**Do not** use the phrasing suggested in spec §15.2 — *"MIT-licensed Gantt chart library with AI
scheduling"*. AI scheduling is not on the roadmap and does not exist; leading with it would be a false
claim on the one post where credibility matters most. Spec §2.2 already concluded that AI is no
longer a differentiator anyway.

**URL:** the docs site landing page, not the GitHub repo. HN readers click through to the repo on
their own; they will not click through *to* docs.

---

## Body

Hi HN — I'm the author.

Every project-management app eventually needs a Gantt chart, and the existing options are all
uncomfortable. dhtmlx PRO and Bryntum are mature and good, from $799 perpetual and $699–1,100 per
developer per year (Bryntum wants an OEM licence on top if you ship it inside a SaaS product). Their
new MIT editions are lighter on your wallet, but they keep the critical path behind the paywall and
they are heavier on your bundle: dhtmlx's Community edition is 336 KiB gzip once you include its
required stylesheet. Frappe Gantt is a
genuinely small 16 KiB, but it has no critical path, only finish-to-start dependencies, and no
TypeScript types at all. So the third option is what a lot of teams actually do: spend two months
building one.

FluxGantt is an attempt at the missing option. The part I'd most like feedback on is the
architecture rather than the feature list:

**The engine is headless.** `createGantt()` imports no DOM API. It holds the task store, the
dependency graph, the working-calendar math and the critical-path solver, and it runs in Node, in a
Worker, or in a test with no jsdom. That configuration is <!--sz:hello.1-->9.1<!--/sz--> KiB gzip. Rendering is something you
opt into.

**Capabilities are separate subpath exports, not methods on a class.** This was the single most
useful thing I learned building it: class prototype methods can never be tree-shaken, so a
monolithic `Gantt` facade bills every consumer for the renderer, the drag handlers and the CSV
exporter whether they call them or not. Splitting the facade into a base plus opt-in mixins
(`withRender`, `withInteraction`, `withIo`, `withTheme`, `withResponsive`) took hello-world from
22.3 KiB to 7.4 KiB without deleting a single feature (it is <!--sz:hello.1-->9.1<!--/sz--> KiB today, after later additions). An editable chart is <!--sz:editable.1-->22.1<!--/sz--> KiB. With io, render
and interaction composed it is <!--sz:kitchen.1-->26.9<!--/sz--> KiB. The hello-world, editable and io + render + interaction sizes are hard CI gates. These figures exclude the Temporal polyfill (~45.8 KiB gzip), which runtimes without native Temporal (Node 22/24, older browsers) need.

**All date math goes through the Temporal API**, never native `Date`. A Gantt chart is date
arithmetic wearing a UI, and native `Date` gets DST transitions and timezones wrong in ways that
surface as a task silently sliding by an hour. The test suite runs across `America/New_York`,
`Asia/Ho_Chi_Minh` and UTC, and across DST boundaries.

**Required host CSS: none.** Every visual property is written inline with a `--fg-*` custom-property
fallback, so the chart paints correctly with zero stylesheet imports and you add CSS only to
override. This is also why the size comparison above includes the competitors' stylesheets — a
chart that doesn't paint isn't a fair number.

**TypeScript is the source of truth, not a `.d.ts` afterthought.** IDs are branded, so passing a
`ResourceId` where a `TaskId` belongs is a compile error rather than a production incident.

What it does today: FS/SS/FF/SF dependencies with lag/lead, hierarchy with summary rollup, critical
path (CPM), a DST-correct working calendar, drag to move/resize/link, keyboard navigation, an ARIA
`treegrid` targeting WCAG 2.1 AA, light/dark theming, touch-adapted layout, JSON/CSV/SVG/PNG
import-export, and React, Vue, Svelte and Angular wrappers (the last two are new, and the Angular one
needs Angular 22). There is also an MCP server, so an AI assistant can drive the engine. Canvas takes
over from SVG automatically above 2,000 tasks.

What it doesn't: resource leveling, baselines, task constraints and MS Project XML are planned for a
paid Pro tier (a perpetual licence that allows SaaS use; planned, not on sale) — worth saying
plainly, since dhtmlx Community offers MS Project import and export for free today, through DHTMLX's online
service.
The core is and stays MIT.

I'd particularly like to hear from anyone who has embedded a Gantt in a product and hit the limits
of one of the existing libraries — I'd rather find out now which of my assumptions about what
matters are wrong.

---

## Notes for the maker comment / replies

Prepared answers for the questions this post will get. Keep them honest; every number below is
re-measurable from the repo.

**"Another Gantt library?"** — Yes, and the differentiator is deliberately not the feature list,
which dhtmlx wins. It's that the engine is separable from the DOM and the bytes are budgeted in CI.

**"How does it compare to Frappe?"** — Frappe is smaller (15.9 KiB vs <!--sz:editable.1-->22.1<!--/sz--> KiB for an editable chart)
and simpler. Link the comparison page and *lead with Frappe winning that row*. Anyone who checks
will find it out in thirty seconds; saying it first is the only position that survives scrutiny.

**"Is the <!--sz:hello.1-->9.1<!--/sz--> KiB number real?"** — It's `pnpm size` output on a bundled, tree-shaken, gzipped
fixture that mounts nothing, and it's enforced on every PR. It excludes the Temporal polyfill
(~45.8 KiB gzip), which you only ship to runtimes without native Temporal (Node 22/24, older browsers). It is genuinely the headless
configuration and genuinely not a chart. An editable chart is <!--sz:editable.1-->22.1<!--/sz--> KiB; that's the number to quote if
someone accuses the small one of being cherry-picked — because it is a fair accusation about a
library people want for its UI.

**"How did you measure the competitors?"** — `tooling/scripts/measure-competitor-bundles.mjs`, which
`npm pack`s each library at a pinned version and gzips its own advertised entry point plus its
stylesheet. Bryntum is deliberately absent: its npm package is a 13 KB placeholder and the real
bundle is behind a login, so there's nothing anyone can independently re-measure.

**"Why not just use a charting library?"** — A Gantt is a scheduler that happens to draw bars. The
hard part is CPM, cascade, working-calendar arithmetic and DST, none of which a charting library has.

**"Is the licensing a bait-and-switch?"** — The core is MIT and stays MIT, critical path included.
Pro is planned as a perpetual licence, not a subscription: the version you buy keeps working, with
12 months of updates and an optional renewal. It allows use in SaaS products with no OEM surcharge.
Nothing currently MIT will move behind the paywall, the four wrappers included.

**"Pre-1.0 — will you maintain it?"** — Point at the CI: unit, e2e, visual-regression, a11y, mobile
and performance suites, plus the size budgets. Don't promise a roadmap date you can't hit.
