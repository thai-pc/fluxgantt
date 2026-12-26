---
'@fluxgantt/core': minor
---

`task.constraint` now takes effect in the critical path and in the `auto` cascade (it was stored but
ignored). `must-start-on` / `must-finish-on` pin a task, `*-no-earlier-than` delays it,
`*-no-later-than` shows as negative slack; `alap` is still not applied.

Beta: `computeCriticalPath` applies these rules by default; a `resolveConstraint` option replaces
them.
