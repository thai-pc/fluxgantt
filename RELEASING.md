# Releasing

Versions and changelogs are automated by [changesets](https://github.com/changesets/changesets).
Nothing publishes as a side effect of merging ordinary work — the release is always an explicit
act.

## The flow

```
your PR (with a changeset)  ->  master  ->  bot opens "chore: version packages" PR
                                                        |
                                            you merge it  ->  npm publish + git tags
```

1. **Every PR that changes a published package carries a changeset.** `pnpm changeset` — pick the
   packages, pick patch/minor/major, write the line that will appear in the changelog. Changes
   scoped entirely to `apps/*`, `examples/*`, `docs/` or tooling need none (see `CONTRIBUTING.md`).
2. **On merge to `master`,** `.github/workflows/release.yml` runs `changesets/action`. With
   changesets pending it opens — or updates — a PR titled `chore: version packages`. That PR
   consumes the changeset files, bumps versions, and writes each `CHANGELOG.md`. **It publishes
   nothing.**
3. **Merging that PR is the release.** The same workflow then sees a versioned commit with no
   pending changesets, packs every package whose version is not on npm yet
   (`tooling/scripts/pack-unpublished.mjs`), publishes those tarballs from a separate job and pushes a
   git tag per package.

Reviewing the version PR before merging it is the whole point of the design: it is the last place
to see exactly which versions are about to exist, and to read the changelog as a consumer will.

## Owner setup

Done, recorded here because each one is invisible in the repo and has to be re-done if the org or
the repo is ever recreated:

- [x] **The `@fluxgantt` npm org exists** and owns the scope (2026-09-24). Verify with
      `curl -s -o /dev/null -w '%{http_code}' https://registry.npmjs.org/-/org/fluxgantt/user`
      — 200 means claimed, 404 means gone.
- [x] **A trusted publisher on npmjs.com for each published package** (`@fluxgantt/core`, `/react`,
      `/vue`, `/svelte`, `/angular`, `/mcp`; package → Settings → Trusted publishing): GitHub Actions,
      user `thai-pc`, repository `fluxgantt`, workflow `release.yml`, environment `npm` (see below), and
      **allow `npm publish`**. There is no npm token. Renaming `release.yml` breaks publishing until
      npmjs.com is updated.

**Adding a package.** Publish its first version by hand (`pnpm pack`, then `npm publish <tarball>
--access public` with 2FA), set publishing access to require 2FA and disallow bypass tokens, then add
its trusted publisher. A new connection expires unless something publishes through it within two days,
so follow it with a release.
- [x] **Settings → Actions → General → "Workflows can create and approve pull requests"**, or
      `changesets/action` cannot open the version PR. Set via
      `gh api -X PUT repos/thai-pc/fluxgantt/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true`
      — deliberately leaving the token at `read`, because `release.yml` declares the write
      permissions it needs itself.
- [x] **The docs site is connected** as a Cloudflare Worker (static assets) and serves
      `https://fluxgantt.thai-pc.com`. It lives in its own repository, whose README holds the exact
      settings (see [Docs site (Cloudflare Workers)](#docs-site-cloudflare-workers) below). (GitHub
      Pages is disabled on this repo and its `docs-deploy.yml` workflow is gone; it was never run.)

### The publish job and its environment

`release.yml` builds and packs in a job with no OIDC token, and publishes the tarballs from a job
that has `id-token: write`, runs no checkout and installs nothing from the repo. That job runs in
the GitHub environment `npm`.

- [x] **GitHub: Settings → Environments → `npm` → Deployment branches and tags: selected branches,
      `master` only.** No required reviewers unless every release should wait for a click.
- [x] **npm: environment `npm` on each package's trusted publisher.** The provider and required fields
      are fixed once a connection is created; to change them, delete it and add it again.

Without the environment on the npm side, npm does not enforce the restriction: a workflow called
`release.yml` on another branch could still request a publishing token.

### A note on the bot's version PR

GitHub gates workflows on PRs opened by an app, so the "Version Packages" PR lands with **zero
checks** and a status of `action_required` until someone approves the runs. Approve from the PR's
Checks tab, or:

```bash
gh api -X POST repos/thai-pc/fluxgantt/actions/runs/<run-id>/approve
```

One approval per head commit — pushing a fixup to the bot branch needs another.

`master` requires the CI checks (`build`, `e2e`, `stackblitz-examples`), so the version PR cannot
be merged until its runs are approved and have passed.

### Registry propagation is not instant

`npm view` and a direct `curl` to the registry returned **404 for several minutes** after a
publish that had already succeeded (verified 2026-09-24: the run logged `Successfully published`
at 15:07 UTC, the registry served 200 at ~15:14). Read the run log, not the registry, to decide
whether a publish worked; check the registry afterwards to confirm what consumers get.

## Docs site (Cloudflare Workers)

**Where it lives.** The docs + landing site (Vocs) is **not in this repository**. It was split out
of `apps/docs` in 2026-11 with `git subtree split`, so its page history is preserved, and now
lives in its own repository (local checkout `fluxgantt-docs`,
[`thai-pc/fluxgantt-docs`](https://github.com/thai-pc/fluxgantt-docs)). It deploys to
**`https://fluxgantt.thai-pc.com`** as a Cloudflare Worker with static assets, through Workers
Builds' Git integration on that repository: a push to its `main` deploys. The exact dashboard
settings (build command, environment variables) are in that repository's README → Deploy.

What stayed here: the product spec (`docs/fluxgantt-spec.md`) and the launch drafts and media
(`docs/launch/`). Neither is a site page.

**After each release** (once the "Version Packages" PR has published), open a PR in the docs repo:

1. Bump its exact pins of `@fluxgantt/core`, `@fluxgantt/react` and `@fluxgantt/vue` to the
   versions just published (`npm view @fluxgantt/core version`, likewise for `react` and `vue`;
   see [Registry propagation](#registry-propagation-is-not-instant)), then `npm install` there so
   its lockfile follows. Its CI (`npm run check:imports`) fails if a page's snippet imports a
   subpath or name the pinned release does not export.
2. **Size and other numeric figures on the site are updated by hand.** `pnpm
   capture:launch-assets` used to rewrite the `sz` markers in the site's pages; it can no longer
   see them and now syncs only this repo's README and `docs/launch/`. Run `pnpm --filter
   @fluxgantt/core size` here and copy the KiB figures into the markers in the docs repo
   (`grep -rn 'sz:' pages` there lists every one: `index.mdx`, `docs/comparison.mdx`,
   `docs/examples.mdx`, `docs/interactions/editing-cells.mdx`). Competitor figures come from
   `node tooling/scripts/measure-competitor-bundles.mjs`, as before.
3. The site's `/docs/quick-start` snippet is no longer covered by `check-snippet-sync.mjs` (which
   now checks the two READMEs only). If the `#region quickstart` block in
   `examples/plain-html-demo/src/main.ts` changed in the release, copy it over by hand.
4. Likewise the site's examples page carries the same StackBlitz links as this README;
   `check-stackblitz-links.mjs` now checks only the README, so a change to the generator's
   folders or start files needs the same edit there.

**Feature PRs.** A PR here that adds or changes documented behaviour needs a **matching docs-repo
PR**, merged when the feature is published (the site documents released versions, and its import
check runs against npm, so an unreleased API fails its CI until the release lands). The PR
template has a checkbox for it.

## Checking a release before it happens

`changeset status` says what would be bumped:

```bash
npx changeset status
```

To see the exact diff the version PR will contain, do it on a scratch branch and throw it away:

```bash
git switch -c scratch/version-preview
pnpm version-packages
git --no-pager diff --stat
git reset --hard HEAD && git switch - && git branch -D scratch/version-preview
```

To inspect what will actually ship in a tarball — the only reliable way to catch a broken
`exports` map, since the workspace resolves through symlinks rather than through `exports`:

```bash
cd packages/core && pnpm pack --pack-destination /tmp
tar -tzf /tmp/fluxgantt-core-*.tgz

cd /tmp && mkdir -p consumer-test && cd consumer-test && npm init -y
npm i /tmp/fluxgantt-core-*.tgz
for s in io render interaction theme responsive viewport conflicts edit-hooks rtl grid grid-editing; do
  node -e "import('@fluxgantt/core/$s').then(() => console.log('ok $s'))"
done
```

Two limits of that check, worth knowing before you trust a green result:

- **`pnpm pack` is not the publish path.** The release runs `changeset publish`, which spawns
  `pnpm publish` per package directory. `pack` and `publish` share the file-collection code, so
  the *contents* are a faithful preview — but only `publish` applies registry-side rules
  (`publishConfig`, `--access`, the 2FA/token check), and only `publish` can fail on them. A
  clean `pack` says "the tarball is right", never "the publish will succeed".
- **The `dist/` it packs is whatever is on disk.** `pack` runs no build. Run `pnpm build` in the
  package first, or you are inspecting a stale or absent `dist`.

Also worth adding once, if you want the type check a consumer gets: compile a scratch project
against the tarball with `skipLibCheck: false`. The `tsc --init` default is `true`, which hides
every problem in our shipped `.d.ts` files — including the known `@js-temporal/polyfill` type
import (see `packages/core/README.md` for why it stays).

`tooling/scripts/check-publish-readiness.mjs` runs in CI on every PR and asserts the registry
metadata (repository/homepage/bugs/keywords, a README, `CHANGELOG.md` in `files`, and the absence
of `engines.node`, which is a repo build bound rather than a consumer one).

## After a release

```bash
npm view @fluxgantt/core version repository homepage keywords
git fetch --tags && git tag | tail
```

Then read the rendered README on npmjs.com — relative links in it resolve against the registry,
not the repo, so a link that works on GitHub can still be broken there.

## Manual check: pinch zoom on iOS Safari

Not automatable (`simctl` has no multi-touch, Playwright WebKit cannot synthesize a two-finger
touch), so run it by hand before a release that touches `withResponsive()`:

1. `xcrun simctl boot` an iPhone simulator, serve `examples/plain-html-demo` and
   `xcrun simctl openurl booted http://<host-ip>:<port>/responsive.html` (also
   `edit-hooks.html?touch=1&pad=2100` for Canvas).
2. In the Simulator window hold **Option** for a two-finger pinch (Option+Shift moves the pair).
3. Checklist: the chart steps one view mode and the date under the midpoint holds; the page does
   not zoom (`visualViewport.scale` stays 1 in Web Inspector); a pinch started with one finger on
   a bar moves nothing; single-finger pan still scrolls; a pinch with both fingers on the header
   band is a page/browser gesture (expected); rotate and re-check; Canvas fixture.
4. Lift one finger OUTSIDE the chart right after a zoom step, then check that a single-finger
   pan still scrolls and a single finger does not zoom (lost-`pointerup` ghost, WebKit may keep
   dispatching to the detached original target).
5. Log whether `gesturestart` fires on the chart. Only if page zoom leaks onto the chart,
   `preventDefault()` `gesturestart`/`gesturechange`/`gestureend` on the container while a pinch
   is active (about +60-80 B gzip) and re-measure `pnpm size`.

## StackBlitz examples

The README (and the docs site's examples page, in its own repository) link six StackBlitz projects (vanilla, React, Vue,
Svelte, Angular, headless) at `https://stackblitz.com/github/thai-pc/fluxgantt/tree/stackblitz/<dir>`. StackBlitz
imports only that folder and installs it with npm, so it cannot open `examples/*` directly
(`workspace:*`, a tsconfig that `extends` outside the folder, Playwright harness pages). Instead:

- **The `stackblitz` branch is generated. Never edit or protect it.** It is a single
  force-pushed commit of standalone copies written by `tooling/scripts/build-stackblitz-examples.mjs`
  (an explicit allow-list of files, `workspace:*` replaced by `^<published version>`, tsconfig
  flattened). Its `.stackblitz-stamp.json` records the source commit and the five package versions.
  The in-repo examples stay on `workspace:*` and keep driving Playwright.
- **It refreshes itself after each release.** `.github/workflows/stackblitz-examples.yml` runs
  when `Release` completes. Whether to regenerate is decided by `tooling/scripts/stackblitz-decide.mjs`
  from state, not from the commit diff: it regenerates when the branch's stamp differs from the
  source commit's versions and either that commit is the version bump (it then waits for the
  registry, up to 20 minutes, see the note above) or the versions already resolve on the registry.
  So ordinary master pushes are green no-ops once the branch is current, and a release whose run
  never happened is picked up by the next master push. It never overwrites a stamp that has
  **newer** versions than the source (a no-op, unless `force`). Then it generates with
  `--check-registry` (fails if an example imports a subpath the published version does not export),
  runs `npm install`, `typecheck` and `build` (`npm start` for headless) in a clean directory, and
  only then force-pushes. A failure leaves the branch at the previous release.
- **Jobs and trust.** `generate` runs only first-party, dependency-free Node (decide, generator,
  artifact validation) and uploads the artifact. `verify` downloads it and does the clean-room
  `npm install` (third-party install scripts), with a read token; its output is discarded.
  `push` needs both, downloads **only** `generate`'s artifact (pinned by artifact ID), validates it
  again (`tooling/scripts/validate-stackblitz-artifact.mjs`: no `.git`, no symlinks, no hidden or
  unexpected entries) and commits it with a git directory outside the tree and a fresh config.
- **Retrying:** "Re-run all jobs" on the failed run, or **Actions → StackBlitz examples → Run
  workflow** with `source_ref` = the release commit, its `@fluxgantt/<pkg>@x.y.z` tag, or `master`
  (`force` regenerates even when the stamp already matches, or is newer). `source_ref` must be a
  branch or tag of this repo, or a commit on `master`; `refs/pull/*` is refused. The source ref
  must contain the generator and the decide script, so nothing before them can be dispatched.
  Runs are serialised by a `concurrency` group, and GitHub keeps only one **pending** run per
  group: a newer run replaces a pending one. That is harmless, because the decision is state-based
  and the next run catches up.
- **Bootstrapped.** The `stackblitz` branch exists, so the StackBlitz links in the README and on the
  docs site resolve. If it is ever deleted, only a version-bump commit or a dispatch recreates it
  (an ordinary master push is a no-op).
- **PR-time check:** the `stackblitz-examples` job in `ci.yml` does the same clean-room install,
  typecheck and build against `pnpm pack` tarballs of the PR's packages, and `check-stackblitz-links.mjs`
  asserts every README link targets the `stackblitz` branch, a generated folder and a generated `?file=`.

Reproduce locally (outside the repo, since npm must not see the workspace):

```bash
pnpm exec turbo run build --filter=@fluxgantt/core --filter=@fluxgantt/react --filter=@fluxgantt/vue
pnpm --filter @fluxgantt/core --filter @fluxgantt/react --filter @fluxgantt/vue exec pnpm pack --pack-destination /tmp/fg-tgz
node tooling/scripts/build-stackblitz-examples.mjs --out /tmp/fg-sb/out --versions local-tarballs=/tmp/fg-tgz
node tooling/scripts/verify-stackblitz-examples.mjs /tmp/fg-sb/out --work /tmp/fg-sb/work
# what the release run checks instead (registry versions + published subpaths):
node tooling/scripts/build-stackblitz-examples.mjs --out /tmp/fg-sb/registry --check-registry
```

**One-time manual gate after the first generated release.** The automated checks prove the
copies install and build with Node, not that StackBlitz's WebContainers run them. Whether Vite 8
(Rolldown and lightningcss, native addons with wasm fallbacks) boots there is **unverified**. Open
each link once in **Chrome, Firefox and Safari** and confirm the chart renders and a
drag works; record the result here. Safari matters most: it has no native Temporal, so it is the
browser that proves the examples' `src/temporal.ts` polyfill bootstrap works.

Result for the Svelte and Angular examples (2026-12-26, checked by hand by the maintainer; branch
stamp svelte 0.1.1 / angular 0.1.1):

- Chrome: [x] Svelte (renders, drag works) · [x] Angular (renders, only with the `lru-cache` pin
  below)
- Firefox: [x] Svelte · [x] Angular (renders, drag works; headless Firefox 162 driven over WebDriver
  BiDi, not Playwright's build)
- Safari: [x] Svelte · [x] Angular (checked by hand by the maintainer; Playwright 1.63 WebKit
  also renders and drags both)

Without a pin, Angular's `ng serve` fails in WebContainers with `TypeError: Cannot write private
member #e` (`lru-cache` >= 11.6.1 via `hosted-git-info`, stackblitz/webcontainer-core#2198). The
generator adds an npm override for the Angular copy (`npmOverrides`); drop it once the issue is
fixed. A generator-only change does not bump a version, so dispatch the workflow with `force` to
regenerate the branch.

Result for the 0.3.0 release (2026-10-16, automated via Playwright 1.63; Vite 8.3.4 booted, so no
Vite 7 pin is needed; the drag was not exercised):

- Chrome: [x] vanilla · [x] React · [x] Vue · [x] headless (prints the critical path)
- Firefox (WebContainers beta): [x] vanilla · [x] React · [x] Vue · [x] headless, on real Firefox
  158 driven by geckodriver 0.37.1 (2026-10-16, branch stamp core 0.3.1 / react 0.3.0 / vue 0.3.0;
  the chart's SVG and task rows rendered in the in-editor preview and in a second tab). Playwright's
  Firefox build only passes headless: its WebContainer preview stays on `.localservice@no-server`
  (blank) for all three UI examples, so do not use it for this check. StackBlitz's first load
  sometimes stalls at "Cloning repo" and needs a retry. Chart header day labels overlap at the
  default narrow width in real Firefox (not compared against Chrome)
- Safari: [x] vanilla · [x] React · [x] Vue · [x] headless, on real Safari 26.6.2 driven by
  `safaridriver` (2026-10-16, core 0.3.1 / react 0.3.0 / vue 0.3.0): the chart rendered and a bar drag
  moved a task by two days in all three UI examples. Safari 26.6.2 has no native Temporal, so this also
  proves the `src/temporal.ts` bootstrap. Playwright cannot drive real Safari; enable Safari →
  Settings → Developer → "Allow remote automation" to use `safaridriver`. WebContainers for Safari are
  beta and the first clone can stall for 6+ minutes; retry before filing a bug.
- Device checks (2026-10-17, core 0.4.0 / react+vue 0.3.1; iOS Simulator iPhone 17, iOS 26.5, Safari 26.5;
  Firefox 158 via geckodriver):
  - iOS Safari: the production demo renders (SVG, Temporal polyfill active, coarse pointer detected);
    the pinned header stays pinned while panning; one-finger pan on the chart and on the header band
    scrolls the chart; touch-dragging a bar commits `task:moved`; long-press on a bar opens the
    edit-hooks menu; the theme toggle cycles auto/light/dark; landscape layout OK.
  - Not verified on a device: tap-to-select (WebDriver cannot synthesize taps on the iOS Simulator;
    covered by the Chromium e2e specs only), pinch-zoom, iPad, real hardware.
  - StackBlitz on iOS Safari is best-effort: the vanilla example opens in the editor but waits for
    "Run this project" (StackBlitz warns about memory on iOS); React, Vue and headless stalled at
    "Cloning repo from GitHub" for 3 minutes.
  - Firefox 158 inside the StackBlitz vanilla preview: a real pointer drag moves a task.

If Vite fails to boot, pin the Vite 7 line for the generated copies only, in
`DEPENDENCY_OVERRIDES` at the top of the generator (the comment there names the keys), then
dispatch the workflow with `force`. Every vanilla, React and Vue entry imports `./temporal.js`
first, which installs `@js-temporal/polyfill` as `globalThis.Temporal` only where the browser has
no native Temporal, so the copies do not depend on the visitor's browser.

## Notes

- **Each package carries a real `LICENSE`,** and `files` lists it explicitly. pnpm does inject the
  workspace-root LICENSE at pack time — verified by packing `@fluxgantt/core` before the copies
  existed and finding `package/LICENSE` in the tarball anyway — so the copies are redundant *for
  pnpm*. They are there because shipping an MIT library whose license text depends on which
  packer ran is the one outcome with no acceptable failure mode: `changeset publish` spawns
  `pnpm publish` today, and would stop injecting the moment anyone published with plain `npm`.
  Having both is not double: pnpm does not add a second copy when the file is already present
  (checked — one `LICENSE` entry in the tarball, not two). Note the copies must be **real files**;
  `npm pack` does not follow symlinks.
- **Provenance attestation comes with trusted publishing,** with no flag (public repository and
  packages only).
- **`baseBranch` is `master`**, not `main`. Changesets diffs against it; pointing it at a branch
  that does not exist fails every command with
  `Failed to find where HEAD diverged from …`.
