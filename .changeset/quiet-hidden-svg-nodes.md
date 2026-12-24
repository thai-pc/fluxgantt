---
'@fluxgantt/core': patch
---

SVG renderer: long charts paint each frame faster. Hidden link handles, the live row labels and the
live grid cells are now hidden with paint properties (`fill`, `fill-opacity`, `stroke-opacity`)
instead of `opacity`, which created one compositor layer-tree effect per element (at 2000 rows,
the main-thread time of a keyboard focus move fell by about 16% with the grid and 32% without it, measured in Chromium).

If your own CSS forced the link handles to stay visible with `.fg-task__link-handle { opacity: 1 }`,
use `fill-opacity: 1; stroke-opacity: 1` instead. Hiding them with `opacity: 0` still works.
