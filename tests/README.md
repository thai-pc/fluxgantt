# Tests (cross-package)

Workspace-level tests run with **Playwright** (config: `playwright.config.ts` at the root) against
`examples/plain-html-demo`. Per-package unit/integration tests live in `packages/*/tests` (vitest).

| Directory | Purpose |
|---|---|
| `e2e/` | Real UI interaction (drag, dependencies, keyboard, export, grid) |
| `visual/` | Screenshot comparison, SVG and Canvas; also the WebKit-only Canvas limit specs |
| `a11y/` | WCAG 2.1 AA checks (Playwright + axe) |
| `mobile/` | Touch and coarse-pointer behaviour (Pixel 5) |
| `performance/` | Mount and repaint time budgets, 1000+ tasks and the Canvas threshold |
| `helpers/` | Shared page helpers |

## Running

```bash
pnpm exec playwright install chromium webkit   # first time
pnpm build                                     # the demo resolves the packages from dist/
pnpm test:e2e
pnpm test:visual
pnpm test:a11y
pnpm test:mobile
pnpm test:performance
pnpm test:webkit-canvas-dimension-guard
pnpm typecheck:tests                           # type-checks the specs and playwright.config.ts
```

Set `PW_PORT` to run two worktrees side by side.

## Visual baselines

Baselines are committed per platform (`*-visual-darwin.png`, `*-visual-linux.png`); neither platform
can regenerate the other's. Update darwin ones locally (`pnpm test:visual --update-snapshots=changed`)
and linux ones from a CI run's actual images, after inspecting each difference.
