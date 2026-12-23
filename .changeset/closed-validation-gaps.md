---
'@fluxgantt/core': minor
---

BREAKING: more input that used to be stored silently now throws, before anything is written.

- `addTask`, `createGantt({ tasks })` and imports throw on: an `id` already in use (`addTask` used
  to replace the task), a `progress` outside `[0, 1]` or not finite, a `duration` that is negative,
  not finite or over 100,000 working hours, and a `parent` chain that leads back to the task.
  An empty `id` throws too.
  Migration: progress is a fraction, not a percentage; use `updateTask` to change an existing task.
- `updateTask` and `resizeTask` throw on a `duration` over 100,000 hours; `updateTask` also on a
  `parent` that would create a cycle.
- `linkTasks` and `createGantt({ dependencies })` throw when an end names a task that does not exist
  (the critical path and auto-scheduling already failed on it) and on a `lag` that is not finite or
  over 100,000 hours either way.
- `linkTasks` and `createGantt({ dependencies })` throw on a dependency `type` other than `FS`,
  `SS`, `FF` or `SF`.
- `importJson` / `importCsv` throw `IoValidationError` on a `duration` or `lag` over that bound.
- `addTask`, `updateTask`, `createGantt({ tasks })` and `TaskStore` throw on a dated `constraint`
  whose `date` is missing or does not parse.
- `createGantt({ calendar })` throws on a time zone, `"HH:MM"` or holiday that does not parse,
  instead of at first use. A calendar with no working time is still accepted, and scheduling over it
  now fails at once rather than after walking a million days.
- An out-of-range working hour or minute now throws. It used to be clamped, so `"24:00"` was read
  as `23:00`; end a day at `"23:59"` instead.

Still accepted: `end` before `start` (reported by `detectConflicts` as `invalid-span`), a `parent`
that does not exist, and far-future dates.

Beta: `TaskStore` (`add`, `update`, constructor) applies the same task checks, including dates, and
`DependencyStore` (`link`) rejects a bad `lag` or `type`. `restore()` still bypasses them.

Some error messages are shorter or different (match on behaviour, not text): among them
`computeCriticalPath()` on an empty chart, the dependency cycle and duplicate messages, and the
missing-`Temporal` message.
