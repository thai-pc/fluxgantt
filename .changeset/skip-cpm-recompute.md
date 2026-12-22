---
'@fluxgantt/core': minor
'@fluxgantt/react': minor
'@fluxgantt/vue': minor
---

A mounted chart now recomputes the critical path only after an edit that can change the schedule
(tasks added, removed or reordered, `start`/`end`/`duration`, dependencies), not after a rename,
progress or colour change. New `enableCriticalPath?: boolean` option (default `true`): `false`
stops the chart from computing or highlighting the critical path. `computeCriticalPath()` is
unaffected.
