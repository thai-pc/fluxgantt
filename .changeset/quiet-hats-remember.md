---
'@fluxgantt/core': minor
---

Fix data loss and ordering problems in undo/redo, and a stale `computed()`.

- Undoing `addTask` no longer also deletes tasks that already named the new id as their `parent`.
- Undoing a removal puts tasks and dependencies back in their original order instead of at the end.
- `computed()` keeps updating when its first read is `peek()`.

Beta: `TaskStore.remove(id, only?)` accepts `only` to remove one task and leave its descendants.
