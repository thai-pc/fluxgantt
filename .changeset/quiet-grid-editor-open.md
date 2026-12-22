---
'@fluxgantt/core': patch
---

Performance: opening and closing a grid cell editor (`withGridEditing`), and moving focus inside a large SVG chart, no
longer re-scan the whole chart on every style recalculation. The row focus frame was shown by a `:has()` rule on the
chart wrapper; it is now shown by the renderer's focus listeners. At 2000 rows the editor's open went from about 44 ms
to about 13 ms and its close from about 21 ms to about 7 ms. No API change. Host CSS that restyles
`.fg-timeline__focus-row` should use the `--fg-task-focus` / `--fg-task-focus-width` tokens; the frame's visibility is
now an inline `display` style.
