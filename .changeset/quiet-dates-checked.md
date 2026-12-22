---
'@fluxgantt/core': minor
---

BREAKING: input that used to be stored silently now throws, before anything is written.

- `addTask` and `createGantt({ tasks })` throw when a task's `start` or `end` does not parse in the
  calendar's time zone (garbage or empty string, impossible day, `new Date(NaN)`, a number,
  missing). Because the dates are now parsed on insert, both also need `Temporal` to be available
  when there is at least one task. Migration: validate or default dates before passing them in.
- `updateTask` throws when the patch has a `progress` outside `[0, 1]` or not finite, or a
  `duration` that is negative or not finite (the `setProgress` / `resizeTask` rules). An absent or
  `undefined` key is not checked. Migration: clamp or omit the value.
- `undo()` / `redo()` throw, changing nothing and keeping the entry, when a date in the entry no
  longer parses (a `Date` object the host mutated after handing it over). They used to write part
  of the entry and lose it.

The messages of two other errors are shorter (invalid `historyLimit`, invalid view mode).
