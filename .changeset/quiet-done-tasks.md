---
'@fluxgantt/core': minor
---

BREAKING: a finished task (`progress >= 1`) is never critical. It has
`isCritical: false`, is left out of `criticalTaskIds`, and is not highlighted or labelled
"critical path" in the chart or in exports. This is on by default and there is no option to turn it off.

- Slack, early/late dates and `projectEnd` are unchanged, so `slackHours` of 0 no longer implies
  `isCritical`. Migration: code that needs the old meaning should test `slackHours <= 1e-6` itself.
- `criticalTaskIds` can now be empty (every zero-slack task is finished).
- A mounted chart recomputes and emits `critical-path:computed` when a progress edit (or its
  undo/redo) crosses 100% and changes the set.
- Summary tasks are judged by their own stored `progress`, not by the progress rolled up from their
  children. A parent drawn at 100% by `rollup` can still be critical.
